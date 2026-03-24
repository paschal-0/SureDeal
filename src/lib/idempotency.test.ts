import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { runIdempotentJson } from "./idempotency";

vi.mock("@/lib/db", () => {
  const records = new Map<
    string,
    {
      requestHash: string;
      responseStatus: number | null;
      responseBody: unknown;
    }
  >();

  return {
    db: {
      idempotencyRequest: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          const compoundKey = `${data.actorId}:${data.scope}:${data.key}`;
          if (records.has(compoundKey)) {
            throw { code: "P2002" };
          }

          records.set(compoundKey, {
            requestHash: data.requestHash,
            responseStatus: null,
            responseBody: null,
          });
          return { id: "idem_1" };
        }),
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          const compoundKey = `${where.actorId_scope_key.actorId}:${where.actorId_scope_key.scope}:${where.actorId_scope_key.key}`;
          return records.get(compoundKey) ?? null;
        }),
        update: vi.fn().mockImplementation(async ({ where, data }) => {
          const compoundKey = `${where.actorId_scope_key.actorId}:${where.actorId_scope_key.scope}:${where.actorId_scope_key.key}`;
          const existing = records.get(compoundKey);
          if (!existing) return null;

          records.set(compoundKey, {
            ...existing,
            responseStatus: data.responseStatus ?? null,
            responseBody: data.responseBody ?? null,
          });

          return null;
        }),
        delete: vi.fn().mockImplementation(async ({ where }) => {
          const compoundKey = `${where.actorId_scope_key.actorId}:${where.actorId_scope_key.scope}:${where.actorId_scope_key.key}`;
          records.delete(compoundKey);
          return null;
        }),
      },
      __resetRecords: () => records.clear(),
    },
  };
});

describe("runIdempotentJson", () => {
  const mockedDb = vi.mocked(db, true) as typeof db & { __resetRecords: () => void };

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.__resetRecords();
  });

  it("executes normally when idempotency key is missing", async () => {
    const response = await runIdempotentJson({
      key: null,
      actorId: "user_1",
      scope: "escrow:create",
      execute: async () => ({ status: 201, body: { ok: true } }),
    });

    const payload = await response.json();
    expect(response.status).toBe(201);
    expect(payload.ok).toBe(true);
  });

  it("replays prior response for same key and payload", async () => {
    let executeCalls = 0;

    const first = await runIdempotentJson({
      key: "idem_key_123",
      actorId: "user_1",
      scope: "escrow:create",
      fingerprint: { amount: 1000, sellerId: "seller_1" },
      execute: async () => {
        executeCalls += 1;
        return {
          status: 201,
          body: { message: "Escrow created", escrowId: "esc_1" },
        };
      },
    });
    expect(first.status).toBe(201);
    expect(executeCalls).toBe(1);

    const second = await runIdempotentJson({
      key: "idem_key_123",
      actorId: "user_1",
      scope: "escrow:create",
      fingerprint: { amount: 1000, sellerId: "seller_1" },
      execute: async () => {
        executeCalls += 1;
        return {
          status: 201,
          body: { message: "Should not execute" },
        };
      },
    });

    const payload = await second.json();
    expect(second.status).toBe(201);
    expect(second.headers.get("Idempotency-Replayed")).toBe("true");
    expect(payload.escrowId).toBe("esc_1");
    expect(executeCalls).toBe(1);
  });

  it("returns 409 when same key is reused with different payload", async () => {
    await runIdempotentJson({
      key: "idem_key_123",
      actorId: "user_1",
      scope: "escrow:create",
      fingerprint: { amount: 1000 },
      execute: async () => ({ status: 201, body: { ok: true } }),
    });

    const replay = await runIdempotentJson({
      key: "idem_key_123",
      actorId: "user_1",
      scope: "escrow:create",
      fingerprint: { amount: 2000 },
      execute: async () => ({ status: 201, body: { ok: true } }),
    });

    expect(replay.status).toBe(409);
  });
});
