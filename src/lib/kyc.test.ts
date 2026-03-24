import { afterEach, describe, expect, it } from "vitest";
import {
  getKycRequiredMinAmountNgn,
  isKycVerified,
  requiresKycForEscrowAmount,
} from "./kyc";

const originalThreshold = process.env.KYC_REQUIRED_MIN_AMOUNT_NGN;

afterEach(() => {
  process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = originalThreshold;
});

describe("kyc helpers", () => {
  it("uses default threshold when env is absent", () => {
    delete process.env.KYC_REQUIRED_MIN_AMOUNT_NGN;
    expect(getKycRequiredMinAmountNgn()).toBe(100000);
  });

  it("uses configured threshold when env is valid", () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "250000";
    expect(getKycRequiredMinAmountNgn()).toBe(250000);
  });

  it("requires kyc at or above threshold", () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "100000";
    expect(requiresKycForEscrowAmount(99999)).toBe(false);
    expect(requiresKycForEscrowAmount(100000)).toBe(true);
  });

  it("recognizes verified kyc status only", () => {
    expect(isKycVerified("VERIFIED")).toBe(true);
    expect(isKycVerified("PENDING")).toBe(false);
  });
});

