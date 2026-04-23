import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateEscrowAmountByTier,
  getKycTierLimitNgn,
  isIdentityBlockedBySanctions,
} from "./compliance";

describe("compliance helpers", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("enforces default KYC tier limits", () => {
    expect(getKycTierLimitNgn("NONE")).toBe(50000);
    expect(
      evaluateEscrowAmountByTier({ amountNgn: 51000, kycStatus: "NONE" }).allowed
    ).toBe(false);
    expect(
      evaluateEscrowAmountByTier({ amountNgn: 120000, kycStatus: "VERIFIED" }).allowed
    ).toBe(true);
  });

  it("blocks sanctions-listed email and domain", () => {
    process.env.SANCTIONS_EMAIL_BLOCKLIST = "bad@example.com";
    process.env.SANCTIONS_DOMAIN_BLOCKLIST = "blocked.com";

    expect(isIdentityBlockedBySanctions("bad@example.com")).toBe(true);
    expect(isIdentityBlockedBySanctions("person@blocked.com")).toBe(true);
    expect(isIdentityBlockedBySanctions("person@safe.com")).toBe(false);
  });
});
