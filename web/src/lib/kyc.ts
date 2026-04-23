import { KycStatus } from "@prisma/client";

const DEFAULT_KYC_REQUIRED_MIN_AMOUNT_NGN = 100000;

export function getKycRequiredMinAmountNgn() {
  const raw = Number.parseFloat(
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN ||
      `${DEFAULT_KYC_REQUIRED_MIN_AMOUNT_NGN}`
  );

  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_KYC_REQUIRED_MIN_AMOUNT_NGN;
  }

  return raw;
}

export function requiresKycForEscrowAmount(amountNgn: number) {
  return amountNgn >= getKycRequiredMinAmountNgn();
}

export function isKycVerified(status: KycStatus) {
  return status === KycStatus.VERIFIED;
}

