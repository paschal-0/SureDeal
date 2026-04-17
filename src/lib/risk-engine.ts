import crypto from "crypto";
import { type KycStatus } from "@prisma/client";
import { writeAdminAuditLog } from "./audit-log";
import { db } from "./db";
import { createRiskReviewCase } from "./risk-review";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type RiskEvent =
  | "ESCROW_CREATE"
  | "FUNDING_INIT"
  | "PAYOUT_INIT"
  | "LOGIN_ATTEMPT";

export type RiskAction =
  | "ALLOW"
  | "REQUIRE_STEP_UP"
  | "MANUAL_REVIEW_HOLD"
  | "TEMPORARY_BLOCK";

export interface RiskRuleHit {
  ruleId: string;
  points: number;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface RiskDecision {
  event: RiskEvent;
  action: RiskAction;
  score: number;
  triggeredRules: RiskRuleHit[];
  summary: string;
  actorId: string;
  subjectUserId: string;
  ipAddress: string;
  source?: string;
  evaluatedAt: string;
}

export interface RiskAssessmentInput {
  event: RiskEvent;
  actorId: string;
  subjectUserId?: string;
  amountKobo?: bigint;
  ipAddress?: string;
  userAgent?: string;
  source?: string;
  resourceId?: string;
  now?: Date;
}

function parseIntEnv(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function parseBigIntEnv(name: string, fallback: bigint) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return BigInt(parsed);
}

function getStepUpThreshold() {
  return Math.max(1, parseIntEnv("RISK_STEP_UP_THRESHOLD", 35));
}

function getManualHoldThreshold() {
  return Math.max(getStepUpThreshold() + 1, parseIntEnv("RISK_MANUAL_REVIEW_THRESHOLD", 60));
}

function getTempBlockThreshold() {
  return Math.max(getManualHoldThreshold() + 1, parseIntEnv("RISK_TEMP_BLOCK_THRESHOLD", 85));
}

function getHighAmountThresholdKobo() {
  return parseBigIntEnv("RISK_HIGH_AMOUNT_KOBO", BigInt(50_000_000)); // NGN 500,000
}

function getVeryHighAmountThresholdKobo() {
  return parseBigIntEnv("RISK_VERY_HIGH_AMOUNT_KOBO", BigInt(150_000_000)); // NGN 1,500,000
}

function getIpChangeThreshold1h() {
  return Math.max(2, parseIntEnv("RISK_IP_CHANGE_THRESHOLD_1H", 3));
}

function getIpChangeThreshold24h() {
  return Math.max(3, parseIntEnv("RISK_IP_CHANGE_THRESHOLD_24H", 5));
}

function getEventVelocityLimit1h() {
  return Math.max(4, parseIntEnv("RISK_EVENT_VELOCITY_LIMIT_1H", 8));
}

function getDisputeSpikeThreshold30d() {
  return Math.max(2, parseIntEnv("RISK_DISPUTE_SPIKE_THRESHOLD_30D", 4));
}

function getUnusualHoursStart() {
  const value = parseIntEnv("RISK_UNUSUAL_HOURS_START", 0);
  return Math.min(Math.max(value, 0), 23);
}

function getUnusualHoursEnd() {
  const value = parseIntEnv("RISK_UNUSUAL_HOURS_END", 5);
  return Math.min(Math.max(value, 1), 24);
}

function resolveAction(score: number): RiskAction {
  if (score >= getTempBlockThreshold()) return "TEMPORARY_BLOCK";
  if (score >= getManualHoldThreshold()) return "MANUAL_REVIEW_HOLD";
  if (score >= getStepUpThreshold()) return "REQUIRE_STEP_UP";
  return "ALLOW";
}

function getLocalHour(now: Date) {
  const timezone = process.env.RISK_LOCAL_TIMEZONE || "Africa/Lagos";
  const hourText = new Intl.DateTimeFormat("en-GB", {
    hour12: false,
    timeZone: timezone,
    hour: "2-digit",
  }).format(now);
  const parsed = Number.parseInt(hourText, 10);
  if (!Number.isFinite(parsed)) return now.getUTCHours();
  return parsed;
}

function getDayOfWeek(now: Date) {
  const timezone = process.env.RISK_LOCAL_TIMEZONE || "Africa/Lagos";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    timeZone: timezone,
  }).format(now);
}

function summarizeDecision(action: RiskAction, score: number, rules: RiskRuleHit[]) {
  if (rules.length === 0) {
    return `No deterministic risk rules triggered. Score ${score}.`;
  }

  const ruleSummary = rules
    .slice(0, 3)
    .map((rule) => `${rule.ruleId} (+${rule.points})`)
    .join(", ");
  return `Action ${action} with score ${score}. Triggered: ${ruleSummary}.`;
}

function hashUserAgent(value?: string) {
  if (!value || value.trim().length === 0) return null;
  return crypto.createHash("sha256").update(value.trim()).digest("hex").slice(0, 16);
}

function isKycVerified(status?: KycStatus | string | null) {
  return status === "VERIFIED";
}

function inferEventBaseRisk(event: RiskEvent) {
  if (event === "PAYOUT_INIT") return 8;
  if (event === "FUNDING_INIT") return 4;
  if (event === "LOGIN_ATTEMPT") return 3;
  return 2;
}

export class RiskBlockedError extends Error {
  readonly decision: RiskDecision;
  readonly status: number;
  readonly payload: Record<string, unknown>;

  constructor(decision: RiskDecision, message?: string) {
    super(message || "Blocked by risk controls.");
    this.name = "RiskBlockedError";
    this.decision = decision;
    this.status = getRiskDecisionHttpStatus(decision.action);
    this.payload = buildRiskBlockedResponse(decision, message);
  }
}

export function isRiskBlockedError(error: unknown): error is RiskBlockedError {
  return error instanceof RiskBlockedError;
}

export function getRiskDecisionHttpStatus(action: RiskAction) {
  if (action === "MANUAL_REVIEW_HOLD") return 423;
  return 403;
}

export function buildRiskBlockedResponse(decision: RiskDecision, fallbackMessage?: string) {
  const defaultMessage =
    decision.action === "REQUIRE_STEP_UP"
      ? "Additional verification is required before this action can continue."
      : decision.action === "MANUAL_REVIEW_HOLD"
      ? "Action is held for manual risk review."
      : "Action is temporarily blocked by risk controls.";

  const actionPayload =
    decision.action === "REQUIRE_STEP_UP"
      ? {
          type: "STEP_UP_VERIFICATION",
          requirements: ["OTP", "KYC_REFRESH", "LIVENESS_CHECK"],
          href: "/dashboard/kyc",
        }
      : decision.action === "MANUAL_REVIEW_HOLD"
      ? {
          type: "MANUAL_REVIEW_HOLD",
          queue: "RISK_REVIEW",
        }
      : {
          type: "TEMPORARY_BLOCK",
          retryAfterMinutes: parseIntEnv("RISK_TEMP_BLOCK_RETRY_MINUTES", 60),
        };

  return {
    error: fallbackMessage || defaultMessage,
    code: `RISK_${decision.action}`,
    action: actionPayload,
    risk: {
      event: decision.event,
      action: decision.action,
      score: decision.score,
      summary: decision.summary,
      triggeredRules: decision.triggeredRules,
      evaluatedAt: decision.evaluatedAt,
    },
  };
}

function safeMetadataObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function collectKnownIps(
  logs: Array<{ ipAddress: string | null }>,
  currentIp: string
) {
  const set = new Set<string>();
  if (currentIp && currentIp !== "unknown") set.add(currentIp);
  for (const entry of logs) {
    if (entry.ipAddress && entry.ipAddress !== "unknown") set.add(entry.ipAddress);
  }
  return set;
}

export async function runRiskAssessment(input: RiskAssessmentInput): Promise<RiskDecision> {
  const now = input.now || new Date();
  const subjectUserId = input.subjectUserId || input.actorId;
  const ipAddress = input.ipAddress || "unknown";
  const userAgentFingerprint = hashUserAgent(input.userAgent);
  const oneHourAgo = new Date(now.getTime() - HOUR_MS);
  const oneDayAgo = new Date(now.getTime() - DAY_MS);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);

  const [subjectUser, riskLogs24h, disputeCount30d, sameEventCount1h, payoutVelocity24h] =
    await Promise.all([
      db.user.findUnique({
        where: { id: subjectUserId },
        select: {
          id: true,
          createdAt: true,
          kycStatus: true,
          lastLoginAt: true,
        },
      }),
      db.adminAuditLog.findMany({
        where: {
          actorId: subjectUserId,
          action: "system.risk.decision",
          createdAt: { gte: oneDayAgo },
        },
        select: {
          ipAddress: true,
          createdAt: true,
          metadata: true,
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      db.dispute.count({
        where: {
          createdAt: { gte: thirtyDaysAgo },
          OR: [
            { openedById: subjectUserId },
            { escrow: { buyerId: subjectUserId } },
            { escrow: { sellerId: subjectUserId } },
          ],
        },
      }),
      db.adminAuditLog.count({
        where: {
          actorId: subjectUserId,
          action: "system.risk.decision",
          createdAt: { gte: oneHourAgo },
          metadata: {
            path: ["event"],
            equals: input.event,
          },
        },
      }),
      input.event === "PAYOUT_INIT"
        ? db.transaction.aggregate({
            where: {
              userId: subjectUserId,
              type: "PAYOUT",
              createdAt: { gte: oneDayAgo },
              status: { in: ["PENDING", "COMPLETED"] },
            },
            _count: { _all: true },
            _sum: { amount: true },
          })
        : Promise.resolve({ _count: { _all: 0 }, _sum: { amount: null } }),
    ]);

  const rules: RiskRuleHit[] = [];
  rules.push({
    ruleId: "event.base_risk",
    points: inferEventBaseRisk(input.event),
    reason: `Baseline risk weighting for ${input.event}.`,
  });

  const logs1h = riskLogs24h.filter((entry) => entry.createdAt >= oneHourAgo);
  const knownIps24h = collectKnownIps(riskLogs24h, ipAddress);
  const knownIps1h = collectKnownIps(logs1h, ipAddress);

  if (knownIps1h.size >= getIpChangeThreshold1h()) {
    rules.push({
      ruleId: "ip.rapid_change_1h",
      points: 18,
      reason: "Rapid IP changes detected in the last hour.",
      metadata: { uniqueIps1h: knownIps1h.size },
    });
  } else if (knownIps24h.size >= getIpChangeThreshold24h()) {
    rules.push({
      ruleId: "ip.churn_24h",
      points: 12,
      reason: "High IP churn detected in the last 24 hours.",
      metadata: { uniqueIps24h: knownIps24h.size },
    });
  }

  if (ipAddress !== "unknown" && riskLogs24h.length > 0) {
    const hasSeenCurrentIp = riskLogs24h.some((entry) => entry.ipAddress === ipAddress);
    if (!hasSeenCurrentIp) {
      rules.push({
        ruleId: "ip.new_for_subject",
        points: 8,
        reason: "Current IP has not been seen recently for this subject.",
        metadata: { ipAddress },
      });
    }
  }

  const knownDevices = new Set<string>();
  for (const logEntry of riskLogs24h) {
    const metadata = safeMetadataObject(logEntry.metadata);
    const fp = metadata.deviceFingerprint;
    if (typeof fp === "string" && fp.length > 0) {
      knownDevices.add(fp);
    }
  }

  if (userAgentFingerprint && knownDevices.size > 0 && !knownDevices.has(userAgentFingerprint)) {
    rules.push({
      ruleId: "device.new_fingerprint",
      points: 8,
      reason: "New device fingerprint for the subject.",
      metadata: { knownDevices24h: knownDevices.size },
    });
  }

  if (knownDevices.size >= 4) {
    rules.push({
      ruleId: "device.churn_24h",
      points: 10,
      reason: "High device churn detected in the last 24 hours.",
      metadata: { uniqueDevices24h: knownDevices.size },
    });
  }

  if (subjectUser) {
    const accountAgeDays = (now.getTime() - subjectUser.createdAt.getTime()) / DAY_MS;
    const amountKobo = input.amountKobo;
    const highAmount = getHighAmountThresholdKobo();
    const veryHighAmount = getVeryHighAmountThresholdKobo();

    if (amountKobo && accountAgeDays <= 7 && amountKobo >= highAmount) {
      rules.push({
        ruleId: "account_age.amount_mismatch_7d",
        points: 18,
        reason: "New account with high amount transaction.",
        metadata: {
          accountAgeDays: Math.floor(accountAgeDays),
          amountKobo: amountKobo.toString(),
        },
      });
    } else if (amountKobo && accountAgeDays <= 30 && amountKobo >= veryHighAmount) {
      rules.push({
        ruleId: "account_age.amount_mismatch_30d",
        points: 14,
        reason: "Early-life account with very high amount transaction.",
        metadata: {
          accountAgeDays: Math.floor(accountAgeDays),
          amountKobo: amountKobo.toString(),
        },
      });
    }

    if (amountKobo && amountKobo >= highAmount && !isKycVerified(subjectUser.kycStatus)) {
      rules.push({
        ruleId: "kyc.high_value_not_verified",
        points: 20,
        reason: "High value movement attempted without verified KYC.",
        metadata: { kycStatus: subjectUser.kycStatus },
      });
    }
  }

  if (disputeCount30d >= getDisputeSpikeThreshold30d()) {
    rules.push({
      ruleId: "disputes.frequency_spike",
      points: disputeCount30d >= getDisputeSpikeThreshold30d() * 2 ? 18 : 12,
      reason: "Dispute frequency spike detected for this subject.",
      metadata: { disputeCount30d },
    });
  }

  if (sameEventCount1h >= getEventVelocityLimit1h()) {
    rules.push({
      ruleId: "velocity.event_spike_1h",
      points: 14,
      reason: "High frequency of similar sensitive events in the last hour.",
      metadata: { sameEventCount1h, event: input.event },
    });
  }

  if (input.event === "PAYOUT_INIT") {
    const payoutCount = payoutVelocity24h._count._all || 0;
    const payoutAmount = payoutVelocity24h._sum.amount || BigInt(0);
    if (payoutCount >= 3) {
      rules.push({
        ruleId: "payout.velocity_count_24h",
        points: 14,
        reason: "Elevated payout count in the last 24 hours.",
        metadata: { payoutCount24h: payoutCount },
      });
    }
    if (payoutAmount >= getVeryHighAmountThresholdKobo()) {
      rules.push({
        ruleId: "payout.velocity_amount_24h",
        points: 16,
        reason: "Elevated payout amount in the last 24 hours.",
        metadata: { payoutAmount24h: payoutAmount.toString() },
      });
    }
  }

  const localHour = getLocalHour(now);
  const localDay = getDayOfWeek(now);
  const unusualStart = getUnusualHoursStart();
  const unusualEnd = getUnusualHoursEnd();
  const inUnusualWindow = localHour >= unusualStart && localHour < unusualEnd;
  const isWeekend = localDay === "Sat" || localDay === "Sun";

  if (inUnusualWindow && ["LOGIN_ATTEMPT", "PAYOUT_INIT", "FUNDING_INIT"].includes(input.event)) {
    rules.push({
      ruleId: "timing.unusual_hour_window",
      points: 12,
      reason: "Sensitive action attempted in unusual local-time window.",
      metadata: { localHour, localDay },
    });
  }

  if (isWeekend && localHour < 6 && input.event === "PAYOUT_INIT") {
    rules.push({
      ruleId: "timing.weekend_night_payout",
      points: 6,
      reason: "Weekend night payout attempt.",
      metadata: { localHour, localDay },
    });
  }

  const score = rules.reduce((sum, rule) => sum + rule.points, 0);
  const action = resolveAction(score);
  const decision: RiskDecision = {
    event: input.event,
    action,
    score,
    triggeredRules: rules.sort((a, b) => b.points - a.points),
    summary: summarizeDecision(action, score, rules),
    actorId: input.actorId,
    subjectUserId,
    ipAddress,
    source: input.source,
    evaluatedAt: now.toISOString(),
  };

  await writeAdminAuditLog({
    actorId: input.actorId,
    action: "system.risk.decision",
    targetType: "user",
    targetId: subjectUserId,
    ipAddress,
    userAgent: input.userAgent,
    metadata: {
      event: input.event,
      action: decision.action,
      score: decision.score,
      source: input.source,
      resourceId: input.resourceId,
      subjectUserId,
      deviceFingerprint: userAgentFingerprint || undefined,
      triggeredRules: decision.triggeredRules.map((rule) => ({
        ruleId: rule.ruleId,
        points: rule.points,
        reason: rule.reason,
        metadata: rule.metadata,
      })),
    },
  });

  if (decision.action !== "ALLOW") {
    await createRiskReviewCase({
      actorId: input.actorId,
      subjectUserId,
      event: input.event,
      action: decision.action,
      score: decision.score,
      summary: decision.summary,
      triggeredRules: decision.triggeredRules.map((rule) => ({
        ruleId: rule.ruleId,
        points: rule.points,
        reason: rule.reason,
        metadata: rule.metadata,
      })),
      source: input.source,
      resourceId: input.resourceId,
      ipAddress,
      userAgent: input.userAgent,
      now,
    });

    await writeAdminAuditLog({
      actorId: input.actorId,
      action:
        decision.action === "REQUIRE_STEP_UP"
          ? "system.risk.step_up.required"
          : decision.action === "MANUAL_REVIEW_HOLD"
          ? "system.risk.manual_review.hold"
          : "system.risk.temporary_block",
      targetType: "risk_event",
      targetId: input.resourceId || subjectUserId,
      ipAddress,
      userAgent: input.userAgent,
      metadata: {
        event: decision.event,
        score: decision.score,
        source: input.source,
        subjectUserId,
      },
    });
  }

  return decision;
}
