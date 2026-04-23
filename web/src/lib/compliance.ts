import { KycStatus } from "@prisma/client";

const DEFAULT_LIMITS_NGN: Record<KycStatus, number> = {
  NONE: 50000,
  PENDING: 200000,
  VERIFIED: 10000000,
  REJECTED: 0,
};

function parseCsvLower(value: string | undefined) {
  if (!value) return [];
  return value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

function getDomain(email: string) {
  const normalized = email.trim().toLowerCase();
  const [, domain = ""] = normalized.split("@");
  return domain;
}

export function getKycTierLimitNgn(status: KycStatus) {
  const envKey = `KYC_TIER_LIMIT_${status}_NGN`;
  const raw = Number.parseFloat(process.env[envKey] || "");
  if (Number.isFinite(raw) && raw >= 0) return raw;
  return DEFAULT_LIMITS_NGN[status];
}

export function getSanctionsBlocklist() {
  return {
    blockedEmails: new Set(parseCsvLower(process.env.SANCTIONS_EMAIL_BLOCKLIST)),
    blockedDomains: new Set(parseCsvLower(process.env.SANCTIONS_DOMAIN_BLOCKLIST)),
  };
}

export function isIdentityBlockedBySanctions(email: string) {
  const normalized = email.trim().toLowerCase();
  const domain = getDomain(normalized);
  const list = getSanctionsBlocklist();

  return (
    list.blockedEmails.has(normalized) ||
    (domain.length > 0 && list.blockedDomains.has(domain))
  );
}

export function evaluateEscrowAmountByTier(params: {
  amountNgn: number;
  kycStatus: KycStatus;
}) {
  const limitNgn = getKycTierLimitNgn(params.kycStatus);
  return {
    allowed: params.amountNgn <= limitNgn,
    limitNgn,
  };
}
