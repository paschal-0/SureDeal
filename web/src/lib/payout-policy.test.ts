import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import {
  getPayoutApprovalThresholdKobo,
  getPayoutSecondaryApprovalThresholdKobo,
  getRequiredPayoutApprovals,
  getPayoutMaxRetryAttempts,
  isPayoutExecutionFrozen,
  shouldRequirePayoutApproval,
} from "./payout-policy";

vi.mock("./db", () => ({
  db: {
    adminAuditLog: {
      findFirst: vi.fn(),
    },
  },
}));

describe("payout policy", () => {
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.PAYOUT_APPROVAL_THRESHOLD_KOBO;
    delete process.env.PAYOUT_SECOND_APPROVAL_THRESHOLD_KOBO;
    delete process.env.PAYOUT_MAX_RETRY_ATTEMPTS;
    delete process.env.PAYOUTS_FROZEN;
  });

  it("uses threshold env for approval requirement", () => {
    process.env.PAYOUT_APPROVAL_THRESHOLD_KOBO = "1000";
    expect(getPayoutApprovalThresholdKobo()).toBe(BigInt(1000));
    expect(shouldRequirePayoutApproval(BigInt(1001))).toBe(true);
    expect(shouldRequirePayoutApproval(BigInt(999))).toBe(false);
  });

  it("maps payouts to one or two approval levels", () => {
    process.env.PAYOUT_APPROVAL_THRESHOLD_KOBO = "1000";
    process.env.PAYOUT_SECOND_APPROVAL_THRESHOLD_KOBO = "5000";
    expect(getPayoutSecondaryApprovalThresholdKobo()).toBe(BigInt(5000));
    expect(getRequiredPayoutApprovals(BigInt(999))).toBe(0);
    expect(getRequiredPayoutApprovals(BigInt(1500))).toBe(1);
    expect(getRequiredPayoutApprovals(BigInt(5000))).toBe(2);
    expect(getRequiredPayoutApprovals(BigInt(20000))).toBe(2);
  });

  it("reads max retry attempts with defaults", () => {
    expect(getPayoutMaxRetryAttempts()).toBe(5);
    process.env.PAYOUT_MAX_RETRY_ATTEMPTS = "8";
    expect(getPayoutMaxRetryAttempts()).toBe(8);
  });

  it("resolves payout freeze from control logs", async () => {
    mockedDb.adminAuditLog.findFirst.mockResolvedValueOnce({
      action: "system.payout.freeze",
    } as never);
    await expect(isPayoutExecutionFrozen()).resolves.toBe(true);
  });
});
