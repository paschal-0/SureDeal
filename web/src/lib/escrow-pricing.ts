import type { EscrowFeePayer } from "@prisma/client";

export const LEGACY_ESCROW_FEE_PAYER: EscrowFeePayer = "SELLER";
export const DEFAULT_NEW_ESCROW_FEE_PAYER: EscrowFeePayer = "BUYER";

interface EscrowPricingInput {
  amountKobo: bigint;
  feeKobo: bigint;
  feePayer?: EscrowFeePayer | null;
}

interface EscrowRefundPricingInput extends EscrowPricingInput {
  refundFeeToBuyer?: boolean;
}

export interface EscrowRefundBreakdown {
  refundAmountKobo: bigint;
  refundedFeeKobo: bigint;
}

export function resolveEscrowFeePayer(
  feePayer: EscrowFeePayer | null | undefined
): EscrowFeePayer {
  return feePayer ?? LEGACY_ESCROW_FEE_PAYER;
}

export function computeEscrowFundingAmountKobo(input: EscrowPricingInput): bigint {
  return resolveEscrowFeePayer(input.feePayer) === "BUYER"
    ? input.amountKobo + input.feeKobo
    : input.amountKobo;
}

export function computeEscrowPayoutAmountKobo(input: EscrowPricingInput): bigint {
  return resolveEscrowFeePayer(input.feePayer) === "BUYER"
    ? input.amountKobo
    : input.amountKobo - input.feeKobo;
}

export function computeEscrowRefundBreakdown(
  input: EscrowRefundPricingInput
): EscrowRefundBreakdown {
  const feePayer = resolveEscrowFeePayer(input.feePayer);
  if (feePayer === "BUYER" && input.refundFeeToBuyer) {
    return {
      refundAmountKobo: input.amountKobo + input.feeKobo,
      refundedFeeKobo: input.feeKobo,
    };
  }
  return {
    refundAmountKobo: input.amountKobo,
    refundedFeeKobo: BigInt(0),
  };
}

export function computeEscrowRefundAmountKobo(input: EscrowRefundPricingInput): bigint {
  return computeEscrowRefundBreakdown(input).refundAmountKobo;
}
