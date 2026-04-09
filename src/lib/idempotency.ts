import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { toJsonSafe } from "@/lib/api-response";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/;

interface IdempotentResult<TBody> {
  status: number;
  body: TBody;
}

interface RunIdempotentJsonOptions<TBody> {
  key: string | null;
  actorId: string;
  scope: string;
  fingerprint?: unknown;
  execute: () => Promise<IdempotentResult<TBody>>;
}

function serializeStable(value: unknown): string {
  if (value === null) return "null";

  if (typeof value === "bigint") {
    return JSON.stringify(value.toString());
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }

  if (typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((entry) => serializeStable(entry)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );

  return `{${entries
    .map(([key, entry]) => `${JSON.stringify(key)}:${serializeStable(entry)}`)
    .join(",")}}`;
}

function hashFingerprint(scope: string, fingerprint: unknown) {
  const stable = serializeStable({ scope, fingerprint: fingerprint ?? null });
  return createHash("sha256").update(stable).digest("hex");
}

function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null) return null;

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => toPrismaJsonValue(entry)) as Prisma.InputJsonArray;
  }

  if (typeof value === "object") {
    const normalized: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === "undefined") continue;
      normalized[key] = toPrismaJsonValue(entry);
    }
    return normalized as Prisma.InputJsonObject;
  }

  return String(value);
}

function toJsonResponse<TBody>(result: IdempotentResult<TBody>) {
  return NextResponse.json(toJsonSafe(result.body), { status: result.status });
}

export async function runIdempotentJson<TBody>(
  options: RunIdempotentJsonOptions<TBody>
) {
  const idempotencyKey = options.key?.trim() || null;
  if (!idempotencyKey) {
    const result = await options.execute();
    return toJsonResponse(result);
  }

  if (!IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    return NextResponse.json(
      {
        error:
          "Invalid Idempotency-Key header. Use 8-128 characters: letters, numbers, colon, underscore, hyphen.",
      },
      { status: 400 }
    );
  }

  const requestHash = hashFingerprint(options.scope, options.fingerprint);
  const compositeWhere = {
    actorId_scope_key: {
      actorId: options.actorId,
      scope: options.scope,
      key: idempotencyKey,
    },
  } as const;

  try {
    await db.idempotencyRequest.create({
      data: {
        actorId: options.actorId,
        scope: options.scope,
        key: idempotencyKey,
        requestHash,
      },
    });
  } catch (error) {
    const prismaKnownRequestErrorCtor =
      (Prisma as unknown as { PrismaClientKnownRequestError?: unknown })
        ?.PrismaClientKnownRequestError;
    const isKnownRequestErrorCtor =
      typeof prismaKnownRequestErrorCtor === "function";

    const duplicateKey =
      (isKnownRequestErrorCtor &&
        error instanceof
          (prismaKnownRequestErrorCtor as new (...args: never[]) => {
            code?: string;
          }) &&
        error.code === "P2002") ||
      (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002");

    if (!duplicateKey) {
      throw error;
    }

    const existing = await db.idempotencyRequest.findUnique({
      where: compositeWhere,
      select: {
        requestHash: true,
        responseStatus: true,
        responseBody: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Idempotency key is locked. Retry the request." },
        { status: 409 }
      );
    }

    if (existing.requestHash !== requestHash) {
      return NextResponse.json(
        {
          error:
            "Idempotency key was already used with a different request payload.",
        },
        { status: 409 }
      );
    }

    if (typeof existing.responseStatus === "number") {
      const response = NextResponse.json(existing.responseBody, {
        status: existing.responseStatus,
      });
      response.headers.set("Idempotency-Replayed", "true");
      return response;
    }

    return NextResponse.json(
      { error: "A request with this idempotency key is still processing." },
      { status: 409 }
    );
  }

  try {
    const result = await options.execute();
    const normalizedBody = toPrismaJsonValue(result.body);

    await db.idempotencyRequest.update({
      where: compositeWhere,
      data: {
        responseStatus: result.status,
        responseBody:
          normalizedBody === null ? Prisma.JsonNull : normalizedBody,
        completedAt: new Date(),
      },
    });

    return toJsonResponse(result);
  } catch (error) {
    await db.idempotencyRequest.delete({ where: compositeWhere }).catch(() => {
      logger.warn("Failed to clean idempotency key after execution error", {
        actorId: options.actorId,
        scope: options.scope,
      });
    });
    throw error;
  }
}
