import crypto from "crypto";
import { KycStatus, Prisma } from "@prisma/client";
import { db } from "./db";
import { notifyUsers } from "./notifications";
import { writeAdminAuditLog } from "./audit-log";

function toMetaObject(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapProviderStatusToKyc(status: string) {
  const normalized = status.trim().toLowerCase();
  if (["approved", "verified", "passed", "success", "complete"].includes(normalized)) {
    return "VERIFIED" satisfies KycStatus;
  }
  if (
    ["rejected", "declined", "failed", "error", "unverified"].includes(normalized)
  ) {
    return "REJECTED" satisfies KycStatus;
  }
  return "PENDING" satisfies KycStatus;
}

function safeBvnPreview(bvn: string) {
  const trimmed = bvn.trim();
  if (trimmed.length <= 4) return trimmed;
  return `*******${trimmed.slice(-4)}`;
}

export async function recordKycSessionCreated(params: {
  actorId: string;
  provider: string;
  sessionId: string;
  iframeUrl: string;
  reference?: string;
  expiresAt?: string;
  bvn: string;
  documentType: string;
}) {
  await writeAdminAuditLog({
    actorId: params.actorId,
    action: "kyc.session.created",
    targetType: "kyc_session",
    targetId: params.sessionId,
    metadata: {
      userId: params.actorId,
      provider: params.provider,
      sessionId: params.sessionId,
      iframeUrl: params.iframeUrl,
      reference: params.reference,
      expiresAt: params.expiresAt,
      bvnPreview: safeBvnPreview(params.bvn),
      documentType: params.documentType,
      checks: ["document", "bvn", "liveness"],
      status: "PENDING",
    },
  });
}

export async function getCurrentKycSessionForUser(userId: string) {
  const latest = await db.adminAuditLog.findFirst({
    where: {
      action: { in: ["kyc.session.created", "kyc.session.updated"] },
      targetType: "kyc_session",
      metadata: {
        path: ["userId"],
        equals: userId,
      },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      targetId: true,
      metadata: true,
      createdAt: true,
    },
  });

  if (!latest) return null;
  const metadata = toMetaObject(latest.metadata);
  return {
    id: latest.id,
    sessionId:
      typeof metadata.sessionId === "string"
        ? metadata.sessionId
        : latest.targetId || "",
    status: typeof metadata.status === "string" ? metadata.status : "PENDING",
    provider: typeof metadata.provider === "string" ? metadata.provider : "unknown",
    iframeUrl: typeof metadata.iframeUrl === "string" ? metadata.iframeUrl : null,
    reference: typeof metadata.reference === "string" ? metadata.reference : null,
    expiresAt: typeof metadata.expiresAt === "string" ? metadata.expiresAt : null,
    createdAt: latest.createdAt.toISOString(),
    raw: metadata.raw || null,
  };
}

export function verifyKycWebhookSignature(body: string, signature: string | null) {
  const secret = process.env.KYC_WEBHOOK_SECRET?.trim();
  const allowInsecureWebhook =
    process.env.ALLOW_INSECURE_KYC_WEBHOOKS === "1" && process.env.NODE_ENV !== "production";
  if (!secret) return allowInsecureWebhook;
  if (!signature) return false;

  const normalizedSignature = signature.replace(/^sha256=/i, "").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(normalizedSignature)) {
    return false;
  }

  const digest = crypto.createHmac("sha256", secret).update(body).digest("hex");
  const digestBuffer = Buffer.from(digest, "hex");
  const signatureBuffer = Buffer.from(normalizedSignature, "hex");
  if (digestBuffer.length !== signatureBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(digestBuffer, signatureBuffer);
}

export function normalizeKycWebhookPayload(raw: Record<string, unknown>) {
  const data =
    raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;

  const sessionIdCandidates = [
    data.sessionId,
    data.session_id,
    data.verificationId,
    data.reference,
    raw.sessionId,
    raw.session_id,
  ];
  const userIdCandidates = [data.userId, data.user_id, raw.userId, raw.user_id];
  const statusCandidates = [data.status, data.result, raw.status];
  const reasonCandidates = [data.reason, data.message, raw.reason, raw.message];
  const providerCandidates = [raw.provider, data.provider];

  const sessionId = sessionIdCandidates.find(
    (v) => typeof v === "string" && v.trim().length > 0
  ) as string | undefined;
  const status = statusCandidates.find(
    (v) => typeof v === "string" && v.trim().length > 0
  ) as string | undefined;

  return {
    sessionId: sessionId?.trim(),
    userId: (userIdCandidates.find((v) => typeof v === "string") as string | undefined)?.trim(),
    status: status?.trim(),
    reason:
      (reasonCandidates.find((v) => typeof v === "string") as string | undefined)?.trim() ||
      undefined,
    provider:
      (providerCandidates.find((v) => typeof v === "string") as string | undefined)?.trim() ||
      "external",
    raw,
  };
}

export async function applyKycVerificationResult(params: {
  sessionId: string;
  userId?: string;
  providerStatus: string;
  provider: string;
  reason?: string;
  raw: Record<string, unknown>;
}) {
  const priorSession = await db.adminAuditLog.findFirst({
    where: {
      targetType: "kyc_session",
      targetId: params.sessionId,
      action: { in: ["kyc.session.created", "kyc.session.updated"] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      actorId: true,
      metadata: true,
    },
  });

  const priorMeta = toMetaObject(priorSession?.metadata ?? null);
  const resolvedUserId =
    params.userId ||
    (typeof priorMeta.userId === "string" ? priorMeta.userId : undefined) ||
    priorSession?.actorId ||
    undefined;

  if (!resolvedUserId) {
    throw new Error("Unable to resolve KYC subject user.");
  }

  const nextStatus = mapProviderStatusToKyc(params.providerStatus);
  await db.user.update({
    where: { id: resolvedUserId },
    data: { kycStatus: nextStatus },
  });

  await writeAdminAuditLog({
    actorId: resolvedUserId,
    action: "kyc.session.updated",
    targetType: "kyc_session",
    targetId: params.sessionId,
    metadata: {
      ...(priorMeta || {}),
      userId: resolvedUserId,
      provider: params.provider,
      sessionId: params.sessionId,
      providerStatus: params.providerStatus,
      status: nextStatus,
      reason: params.reason,
      processedAt: new Date().toISOString(),
      raw: params.raw,
    },
  });

  if (nextStatus === "VERIFIED" || nextStatus === "REJECTED") {
    await notifyUsers([
      {
        userId: resolvedUserId,
        type: nextStatus === "VERIFIED" ? "KYC_APPROVED" : "KYC_REJECTED",
        title: nextStatus === "VERIFIED" ? "KYC verified" : "KYC update required",
        message:
          nextStatus === "VERIFIED"
            ? "Your identity verification is complete. You can now create escrows."
            : "KYC verification failed. Please retry your verification flow.",
        link: "/dashboard/kyc",
        metadata: {
          sessionId: params.sessionId,
          provider: params.provider,
          providerStatus: params.providerStatus,
          reason: params.reason,
        },
      },
    ]);
  }

  return {
    userId: resolvedUserId,
    kycStatus: nextStatus,
  };
}
