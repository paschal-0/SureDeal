import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { writeAdminAuditLog } from "./audit-log";

vi.mock("@/lib/db", () => ({
  db: {
    adminAuditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("writeAdminAuditLog", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedLogger = vi.mocked(logger, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes normalized metadata payload", async () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    mockedDb.adminAuditLog.create.mockResolvedValue({ id: "log_1" } as never);

    await writeAdminAuditLog({
      action: "DISPUTE_RESOLVED",
      targetType: "DISPUTE",
      targetId: "dsp_1",
      metadata: {
        amount: 10n,
        createdAt,
        nested: {
          ok: true,
          skip: undefined,
        },
        flags: [1n, "x"],
      },
    });

    expect(mockedDb.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: null,
        action: "DISPUTE_RESOLVED",
        targetType: "DISPUTE",
        targetId: "dsp_1",
        metadata: {
          amount: "10",
          createdAt: "2026-01-01T00:00:00.000Z",
          nested: { ok: true },
          flags: ["1", "x"],
        },
      }),
    });
  });

  it("omits metadata when not provided", async () => {
    mockedDb.adminAuditLog.create.mockResolvedValue({ id: "log_2" } as never);

    await writeAdminAuditLog({
      actorId: "admin_1",
      action: "KYC_UPDATED",
    });

    expect(mockedDb.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "admin_1",
        action: "KYC_UPDATED",
        metadata: undefined,
      }),
    });
  });

  it("swallows write errors and logs warning", async () => {
    mockedDb.adminAuditLog.create.mockRejectedValue(new Error("db unavailable"));

    await expect(
      writeAdminAuditLog({
        actorId: "admin_1",
        action: "OPS_RUN",
      })
    ).resolves.toBeUndefined();

    expect(mockedLogger.warn).toHaveBeenCalledWith(
      "Failed to write admin audit log",
      expect.objectContaining({
        action: "OPS_RUN",
        error: "db unavailable",
      })
    );
  });
});
