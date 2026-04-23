import { describe, expect, it } from "vitest";
import {
  computeEscrowRefundBreakdown,
  computeEscrowFundingAmountKobo,
  computeEscrowPayoutAmountKobo,
  computeEscrowRefundAmountKobo,
} from "./escrow-pricing";

describe("escrow-pricing", () => {
  const amountKobo = BigInt(100000);
  const feeKobo = BigInt(2500);

  it("uses buyer-paid fee model for funding and payout", () => {
    expect(
      computeEscrowFundingAmountKobo({ amountKobo, feeKobo, feePayer: "BUYER" })
    ).toBe(BigInt(102500));
    expect(
      computeEscrowPayoutAmountKobo({ amountKobo, feeKobo, feePayer: "BUYER" })
    ).toBe(BigInt(100000));
  });

  it("defaults buyer refund to principal only and supports fee-inclusive exception", () => {
    expect(
      computeEscrowRefundAmountKobo({ amountKobo, feeKobo, feePayer: "BUYER" })
    ).toBe(BigInt(100000));
    expect(
      computeEscrowRefundAmountKobo({
        amountKobo,
        feeKobo,
        feePayer: "BUYER",
        refundFeeToBuyer: true,
      })
    ).toBe(BigInt(102500));
    expect(
      computeEscrowRefundBreakdown({
        amountKobo,
        feeKobo,
        feePayer: "BUYER",
        refundFeeToBuyer: true,
      })
    ).toEqual({
      refundAmountKobo: BigInt(102500),
      refundedFeeKobo: BigInt(2500),
    });
  });

  it("keeps legacy seller-paid fee behavior", () => {
    expect(
      computeEscrowFundingAmountKobo({ amountKobo, feeKobo, feePayer: "SELLER" })
    ).toBe(BigInt(100000));
    expect(
      computeEscrowPayoutAmountKobo({ amountKobo, feeKobo, feePayer: "SELLER" })
    ).toBe(BigInt(97500));
    expect(
      computeEscrowRefundAmountKobo({ amountKobo, feeKobo, feePayer: "SELLER" })
    ).toBe(BigInt(100000));
  });
});
