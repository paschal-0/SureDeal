import { db } from "./db";

const DEFAULT_APPROVAL_THRESHOLD_KOBO = BigInt(5_000_000); // NGN 50,000
const DEFAULT_MAX_RETRY_ATTEMPTS = 5;
const DEFAULT_FREEZE_THRESHOLD_KOBO = BigInt(100_000); // NGN 1,000

function parseBigIntEnv(value: string | undefined, fallback: bigint) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return BigInt(parsed);
}

export function getPayoutApprovalThresholdKobo() {
  return parseBigIntEnv(
    process.env.PAYOUT_APPROVAL_THRESHOLD_KOBO,
    DEFAULT_APPROVAL_THRESHOLD_KOBO
  );
}

export function shouldRequirePayoutApproval(payoutAmountKobo: bigint) {
  return payoutAmountKobo >= getPayoutApprovalThresholdKobo();
}

export function getPayoutMaxRetryAttempts() {
  const parsed = Number.parseInt(process.env.PAYOUT_MAX_RETRY_ATTEMPTS || "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_MAX_RETRY_ATTEMPTS;
  return Math.min(parsed, 20);
}

export function getPayoutFreezeThresholdKobo() {
  return parseBigIntEnv(
    process.env.RECONCILIATION_FREEZE_THRESHOLD_KOBO,
    DEFAULT_FREEZE_THRESHOLD_KOBO
  );
}

export async function isPayoutExecutionFrozen() {
  if (process.env.PAYOUTS_FROZEN === "1") return true;
  if (process.env.PAYOUTS_FROZEN === "0") return false;

  try {
    const latestControl = await db.adminAuditLog.findFirst({
      where: {
        action: { in: ["system.payout.freeze", "system.payout.unfreeze"] },
        targetType: "control",
        targetId: "payouts",
      },
      select: { action: true },
      orderBy: { createdAt: "desc" },
    });

    return latestControl?.action === "system.payout.freeze";
  } catch {
    // Fail-open for runtime resilience if audit logging path is unavailable.
    return false;
  }
}
