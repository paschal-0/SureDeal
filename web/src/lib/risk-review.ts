import { Prisma, RiskReviewCaseStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";

export type RiskDecisionAction =
  | "ALLOW"
  | "REQUIRE_STEP_UP"
  | "MANUAL_REVIEW_HOLD"
  | "TEMPORARY_BLOCK";

export type RiskReviewDecision =
  | "ACKNOWLEDGE"
  | "APPROVE"
  | "REJECT"
  | "REQUEST_STEP_UP"
  | "TEMP_BLOCK";

const OPEN_CASE_STATUSES: RiskReviewCaseStatus[] = [
  "OPEN",
  "ACKNOWLEDGED",
  "STEP_UP_REQUIRED",
  "TEMP_BLOCKED",
];

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function getInitialStatus(action: RiskDecisionAction): RiskReviewCaseStatus {
  if (action === "REQUIRE_STEP_UP") return "STEP_UP_REQUIRED";
  if (action === "TEMPORARY_BLOCK") return "TEMP_BLOCKED";
  return "OPEN";
}

export async function createRiskReviewCase(params: {
  actorId: string;
  subjectUserId: string;
  event: string;
  action: RiskDecisionAction;
  score: number;
  summary: string;
  triggeredRules: Array<Record<string, unknown>>;
  source?: string;
  resourceId?: string;
  ipAddress?: string;
  userAgent?: string;
  now?: Date;
}) {
  const now = params.now || new Date();
  const dedupeWindow = new Date(now.getTime() - 60 * 60 * 1000);

  const existing = await db.riskReviewCase.findFirst({
    where: {
      subjectUserId: params.subjectUserId,
      event: params.event,
      action: params.action,
      resourceId: params.resourceId || null,
      status: { in: OPEN_CASE_STATUSES },
      createdAt: { gte: dedupeWindow },
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    return db.riskReviewCase.update({
      where: { id: existing.id },
      data: {
        score: params.score,
        summary: params.summary,
        triggeredRules: toJsonValue(params.triggeredRules),
        source: params.source,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
    });
  }

  return db.riskReviewCase.create({
    data: {
      actorId: params.actorId,
      subjectUserId: params.subjectUserId,
      event: params.event,
      action: params.action,
      score: params.score,
      summary: params.summary,
      triggeredRules: toJsonValue(params.triggeredRules),
      source: params.source,
      resourceId: params.resourceId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      status: getInitialStatus(params.action),
    },
  });
}

export async function listRiskReviewCases(params?: {
  status?: RiskReviewCaseStatus | "OPEN_QUEUE";
  limit?: number;
}) {
  const limit = Math.min(Math.max(params?.limit ?? 100, 1), 300);
  const where =
    params?.status === "OPEN_QUEUE"
      ? { status: { in: OPEN_CASE_STATUSES } }
      : params?.status
        ? { status: params.status }
        : {};

  return db.riskReviewCase.findMany({
    where,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: limit,
  });
}

export async function applyRiskReviewDecision(params: {
  caseId: string;
  actorId: string;
  decision: RiskReviewDecision;
  note?: string;
}) {
  const reviewCase = await db.riskReviewCase.findUnique({
    where: { id: params.caseId },
    select: {
      id: true,
      subjectUserId: true,
      status: true,
      score: true,
      action: true,
      event: true,
    },
  });

  if (!reviewCase) {
    throw new Error("Risk review case not found.");
  }

  const now = new Date();
  const note = params.note?.trim() || null;

  let data: Prisma.RiskReviewCaseUncheckedUpdateInput;
  if (params.decision === "ACKNOWLEDGE") {
    data = {
      status: "ACKNOWLEDGED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
      resolutionNote: note,
    };
  } else if (params.decision === "APPROVE") {
    data = {
      status: "APPROVED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
      resolvedById: params.actorId,
      resolvedAt: now,
      resolutionNote: note,
    };
  } else if (params.decision === "REJECT") {
    data = {
      status: "REJECTED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
      resolvedById: params.actorId,
      resolvedAt: now,
      resolutionNote: note,
    };
  } else if (params.decision === "REQUEST_STEP_UP") {
    data = {
      status: "STEP_UP_REQUIRED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
      resolutionNote: note,
    };
  } else {
    data = {
      status: "TEMP_BLOCKED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
      resolutionNote: note,
    };
  }

  const updated = await db.riskReviewCase.update({
    where: { id: params.caseId },
    data,
  });

  if (params.decision === "REQUEST_STEP_UP") {
    await notifyUsers([
      {
        userId: reviewCase.subjectUserId,
        type: "SYSTEM",
        title: "Additional verification required",
        message: "Your account requires step-up verification before sensitive actions can continue.",
        link: "/dashboard/kyc",
        metadata: {
          caseId: reviewCase.id,
          event: reviewCase.event,
        },
      },
    ]);
  }

  if (params.decision === "TEMP_BLOCK") {
    await notifyUsers([
      {
        userId: reviewCase.subjectUserId,
        type: "SYSTEM",
        title: "Account action temporarily blocked",
        message: "A high-risk action was temporarily blocked pending review.",
        link: "/dashboard",
        metadata: {
          caseId: reviewCase.id,
          event: reviewCase.event,
        },
      },
    ]);
  }

  return updated;
}
