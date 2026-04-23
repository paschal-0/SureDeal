import crypto from "crypto";
import { db } from "@/lib/db";

const RECEIPT_SIGNING_ALGO = "sha256";
const RECEIPT_VERSION = 1;
const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_CONTEXT_KEYS = 25;

type ReceiptType = "DISPUTE_EVIDENCE" | "ESCROW_STAGE_EVIDENCE";

export interface IssuedEvidenceReceipt {
  receiptId: string;
  payloadHash: string;
  signature: string;
  issuedAt: string;
  payload: Record<string, unknown>;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const objectValue = value as Record<string, unknown>;
  const keys = Object.keys(objectValue).sort();
  const pairs = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(objectValue[key])}`);
  return `{${pairs.join(",")}}`;
}

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function signingKey() {
  return (
    process.env.EVIDENCE_RECEIPT_SIGNING_KEY ||
    process.env.DATA_ENCRYPTION_KEY ||
    process.env.NEXTAUTH_SECRET ||
    "suredeal-dev-receipt-key"
  );
}

function sign(value: string) {
  return crypto
    .createHmac(RECEIPT_SIGNING_ALGO, signingKey())
    .update(value)
    .digest("hex");
}

function auditLogClient() {
  const client = db as unknown as {
    adminAuditLog?: {
      create: (args: unknown) => Promise<unknown>;
      findMany: (args: unknown) => Promise<unknown>;
    };
  };
  return client.adminAuditLog || null;
}

export function receiptTargetId(type: ReceiptType, targetRecordId: string) {
  return `${type}:${targetRecordId}`;
}

export async function issueEvidenceUploadReceipt(params: {
  type: ReceiptType;
  targetRecordId: string;
  disputeId?: string;
  escrowId?: string;
  uploadedById: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  fileHash: string;
  captureStage: string;
  capturedAt?: Date | null;
  captureContext?: Record<string, unknown>;
  requestId?: string | null;
}) {
  const issuedAtIso = new Date().toISOString();
  const captureContextHash = params.captureContext
    ? sha256(stableStringify(params.captureContext))
    : null;
  const payload: Record<string, unknown> = {
    version: RECEIPT_VERSION,
    receiptType: params.type,
    targetRecordId: params.targetRecordId,
    disputeId: params.disputeId || null,
    escrowId: params.escrowId || null,
    uploadedById: params.uploadedById,
    fileName: params.fileName,
    fileType: params.fileType,
    fileSize: params.fileSize,
    fileHash: params.fileHash,
    captureStage: params.captureStage,
    capturedAt: params.capturedAt ? params.capturedAt.toISOString() : null,
    captureContextHash,
    requestId: params.requestId || null,
    issuedAt: issuedAtIso,
  };
  const canonical = stableStringify(payload);
  const payloadHash = sha256(canonical);
  const signature = sign(payloadHash);
  const receiptId = receiptTargetId(params.type, params.targetRecordId);

  const audit = auditLogClient();
  if (audit?.create) {
    await audit.create({
      data: {
        action: "evidence.receipt.issued",
        targetType: "evidence_receipt",
        targetId: receiptId,
        metadata: {
          payload,
          payloadHash,
          signature,
        },
      },
    });
  }

  return {
    receiptId,
    payloadHash,
    signature,
    issuedAt: issuedAtIso,
    payload,
  } satisfies IssuedEvidenceReceipt;
}

function validateContextShape(
  value: unknown,
  depth = 0
): { ok: boolean; error?: string } {
  if (depth > 2) {
    return { ok: false, error: "captureContext nesting is too deep (max depth 2)." };
  }
  if (value === null) return { ok: true };
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = validateContextShape(item, depth + 1);
      if (!result.ok) return result;
    }
    return { ok: true };
  }
  if (typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    const keys = Object.keys(objectValue);
    if (depth === 0 && keys.length > MAX_CONTEXT_KEYS) {
      return {
        ok: false,
        error: `captureContext has too many keys (max ${MAX_CONTEXT_KEYS}).`,
      };
    }
    for (const key of keys) {
      const result = validateContextShape(objectValue[key], depth + 1);
      if (!result.ok) return result;
    }
    return { ok: true };
  }
  if (typeof value === "string" && value.length > 500) {
    return { ok: false, error: "captureContext string values must be <= 500 characters." };
  }
  return { ok: true };
}

export function validateEvidenceMetadataIntegrity(params: {
  fileType: string;
  captureStage: string;
  capturedAt?: Date | null;
  captureContext?: Record<string, unknown>;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const warnings: string[] = [];

  if (params.fileType.startsWith("video/") && !params.capturedAt) {
    return {
      ok: false,
      error: "capturedAt is required for video evidence uploads.",
      warnings,
    };
  }

  if (params.capturedAt) {
    const capturedAtMs = params.capturedAt.getTime();
    if (capturedAtMs > now.getTime() + FUTURE_CLOCK_SKEW_MS) {
      return {
        ok: false,
        error: "capturedAt appears to be in the future beyond allowed clock skew.",
        warnings,
      };
    }
    const ageDays = (now.getTime() - capturedAtMs) / (24 * 60 * 60 * 1000);
    if (ageDays > 365) {
      warnings.push("capturedAt is older than 365 days.");
    }
  }

  if (params.captureContext) {
    const shape = validateContextShape(params.captureContext, 0);
    if (!shape.ok) {
      return {
        ok: false,
        error: shape.error || "Invalid captureContext shape.",
        warnings,
      };
    }

    const geoRaw = params.captureContext.geolocation;
    if (geoRaw && typeof geoRaw === "object" && !Array.isArray(geoRaw)) {
      const geo = geoRaw as Record<string, unknown>;
      if (typeof geo.lat === "number" && (geo.lat < -90 || geo.lat > 90)) {
        return { ok: false, error: "captureContext.geolocation.lat is out of range.", warnings };
      }
      if (typeof geo.lng === "number" && (geo.lng < -180 || geo.lng > 180)) {
        return { ok: false, error: "captureContext.geolocation.lng is out of range.", warnings };
      }
    }

    const deviceTimeIso = params.captureContext.deviceTimeIso;
    if (
      params.capturedAt &&
      typeof deviceTimeIso === "string" &&
      deviceTimeIso.trim().length > 0
    ) {
      const parsed = new Date(deviceTimeIso);
      if (!Number.isNaN(parsed.getTime())) {
        const diffMinutes = Math.abs(parsed.getTime() - params.capturedAt.getTime()) / (60 * 1000);
        if (diffMinutes > 30) {
          warnings.push("deviceTimeIso differs from capturedAt by more than 30 minutes.");
        }
      }
    }
  }

  if (params.captureStage === "DISPUTE" && params.fileType.startsWith("image/") && !params.capturedAt) {
    warnings.push("capturedAt was not provided for dispute image evidence.");
  }

  return { ok: true, warnings };
}

export function buildImmutableTimeline<T extends { recordedAtIso: string }>(entries: T[]) {
  const sorted = [...entries].sort(
    (left, right) => new Date(left.recordedAtIso).getTime() - new Date(right.recordedAtIso).getTime()
  );
  let previousHash = "GENESIS";
  const withHashes = sorted.map((entry, index) => {
    const prior = index === 0 ? null : previousHash;
    const entryBody = stableStringify({
      index,
      previousHash,
      entry,
    });
    const entryHash = sha256(entryBody);
    previousHash = entryHash;
    return {
      ...entry,
      chainIndex: index,
      previousHash: prior,
      entryHash,
    };
  });

  const rootHash = withHashes.length > 0 ? withHashes[withHashes.length - 1].entryHash : sha256("EMPTY");
  return {
    entries: withHashes,
    rootHash,
  };
}

export function renderMinimalPdf(lines: string[]) {
  const sanitized = lines.slice(0, 110).map((line) =>
    line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
  );
  const contentLines = [
    "BT",
    "/F1 10 Tf",
    "40 800 Td",
    ...sanitized.flatMap((line, index) =>
      index === 0 ? [`(${line}) Tj`] : ["0 -12 Td", `(${line}) Tj`]
    ),
    "ET",
  ];
  const stream = contentLines.join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    `5 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`,
  ];
  let body = "";
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += `${object}\n`;
  }
  const xrefStart = Buffer.byteLength(`%PDF-1.4\n${body}`, "utf8");
  const xrefRows = ["0000000000 65535 f "];
  for (const offset of offsets) {
    xrefRows.push(`${String(offset + "%PDF-1.4\n".length).padStart(10, "0")} 00000 n `);
  }
  const xref = `xref\n0 ${objects.length + 1}\n${xrefRows.join("\n")}\n`;
  const trailer = `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  const raw = `%PDF-1.4\n${body}${xref}${trailer}`;
  return Buffer.from(raw, "utf8");
}

export async function readEvidenceReceiptsByTargetIds(receiptIds: string[]) {
  const audit = auditLogClient();
  if (!audit?.findMany || receiptIds.length === 0) {
    return new Map<string, IssuedEvidenceReceipt>();
  }
  const records = (await audit.findMany({
    where: {
      action: "evidence.receipt.issued",
      targetType: "evidence_receipt",
      targetId: { in: receiptIds },
    },
    select: {
      targetId: true,
      metadata: true,
      createdAt: true,
    },
  })) as Array<{
    targetId: string;
    metadata: unknown;
    createdAt: Date;
  }>;

  const byId = new Map<string, IssuedEvidenceReceipt>();
  for (const record of records) {
    if (!record.metadata || typeof record.metadata !== "object" || Array.isArray(record.metadata)) {
      continue;
    }
    const meta = record.metadata as Record<string, unknown>;
    const payload = meta.payload;
    const payloadHash = meta.payloadHash;
    const signature = meta.signature;
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      typeof payloadHash !== "string" ||
      typeof signature !== "string"
    ) {
      continue;
    }
    byId.set(record.targetId, {
      receiptId: record.targetId,
      payloadHash,
      signature,
      issuedAt: record.createdAt.toISOString(),
      payload: payload as Record<string, unknown>,
    });
  }

  return byId;
}
