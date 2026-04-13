import { EvidenceCaptureStage, Prisma, VisionDamageSeverity } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications";

const VISION_MODEL_VERSION = "suredeal-cv-v1";

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function tokenize(value: string) {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((token) => token.trim())
    .filter((token) => token.length > 1);
}

function jaccardSimilarity(left: string, right: string) {
  const leftSet = new Set(tokenize(left));
  const rightSet = new Set(tokenize(right));
  if (leftSet.size === 0 || rightSet.size === 0) return 0;

  let intersection = 0;
  for (const token of leftSet) {
    if (rightSet.has(token)) intersection += 1;
  }
  const union = new Set([...leftSet, ...rightSet]).size;
  return union === 0 ? 0 : intersection / union;
}

function keywordScore(haystack: string, keywords: string[]) {
  const lowered = haystack.toLowerCase();
  const hits = keywords.filter((keyword) => lowered.includes(keyword));
  if (keywords.length === 0) return 0;
  return clamp(Math.round((hits.length / keywords.length) * 100), 0, 100);
}

function severityFromDamageScore(score: number): VisionDamageSeverity {
  if (score >= 75) return "SEVERE";
  if (score >= 40) return "MODERATE";
  return "LOW";
}

function detectLikelyChangeStage(params: {
  currentStage: EvidenceCaptureStage;
  damageScore: number;
  tamperScore: number;
  parcelMatchScore: number;
}) {
  if (params.currentStage !== "DISPUTE") {
    return params.currentStage;
  }
  if (params.damageScore >= 70 || params.tamperScore >= 70) {
    return "DELIVERY" as const;
  }
  if (params.parcelMatchScore < 45) {
    return "HANDOFF" as const;
  }
  return "DISPUTE" as const;
}

function jsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function trackingCodesFromText(value: string) {
  return (value.toUpperCase().match(/[A-Z]{2,4}\d{6,12}/g) || []).slice(0, 5);
}

async function analyzeEvidenceItem(params: {
  evidence: {
    id: string;
    disputeId: string;
    captureStage: EvidenceCaptureStage;
    fileHash: string | null;
    fileName: string;
    fileType: string;
    description: string | null;
    evidenceType: string | null;
    createdAt: Date;
    dispute: {
      id: string;
      createdAt: Date;
      escrowId: string;
      reason: string;
    };
  };
}) {
  const descriptor = [
    params.evidence.fileName,
    params.evidence.description || "",
    params.evidence.evidenceType || "",
    params.evidence.fileType,
  ]
    .filter(Boolean)
    .join(" ");

  const damageKeywords = [
    "damage",
    "damaged",
    "broken",
    "cracked",
    "dent",
    "crush",
    "puncture",
    "hole",
    "tear",
    "wet",
    "stain",
  ];
  const tamperKeywords = [
    "tamper",
    "reseal",
    "re-seal",
    "opened",
    "open",
    "seal broken",
    "retaped",
    "repacked",
    "cut",
    "altered",
  ];
  const intactKeywords = ["intact", "sealed", "undamaged", "original", "new"];

  const rawDamageScore = keywordScore(descriptor, damageKeywords);
  const rawTamperScore = keywordScore(descriptor, tamperKeywords);
  const intactSignal = keywordScore(descriptor, intactKeywords);

  const baselineEvidence = await db.escrowEvidence.findMany({
    where: {
      escrowId: params.evidence.dispute.escrowId,
      createdAt: { lte: params.evidence.createdAt },
    },
    select: {
      id: true,
      fileHash: true,
      fileName: true,
      captureStage: true,
      description: true,
      evidenceType: true,
      capturedAt: true,
    },
    take: 40,
    orderBy: { createdAt: "desc" },
  });

  const historicalReuseCount = params.evidence.fileHash
    ? await db.evidence.count({
        where: {
          fileHash: params.evidence.fileHash,
          id: { not: params.evidence.id },
        },
      })
    : 0;

  const duplicateReuseScore = clamp(historicalReuseCount * 25, 0, 100);
  const isExactStageMatch = baselineEvidence.some(
    (item) => Boolean(item.fileHash) && item.fileHash === params.evidence.fileHash
  );

  const bestNameSimilarity = baselineEvidence.reduce((best, item) => {
    const similarity = jaccardSimilarity(params.evidence.fileName, item.fileName);
    return Math.max(best, similarity);
  }, 0);
  const parcelMatchScore = isExactStageMatch
    ? 100
    : clamp(Math.round(bestNameSimilarity * 100), 0, 100);

  const baselineTracking = new Set(
    baselineEvidence.flatMap((item) =>
      trackingCodesFromText(
        [item.fileName, item.description || "", item.evidenceType || ""].join(" ")
      )
    )
  );
  const currentTracking = trackingCodesFromText(descriptor);
  const labelConsistencyScore =
    currentTracking.length === 0
      ? 55
      : clamp(
          Math.round(
            (currentTracking.filter((code) => baselineTracking.has(code)).length /
              currentTracking.length) *
              100
          ),
          0,
          100
        );

  const damageScore = clamp(rawDamageScore - Math.round(intactSignal * 0.4), 0, 100);
  const tamperScore = clamp(rawTamperScore - Math.round(intactSignal * 0.3), 0, 100);
  const likelyChangeStage = detectLikelyChangeStage({
    currentStage: params.evidence.captureStage,
    damageScore,
    tamperScore,
    parcelMatchScore,
  });
  const damageSeverity = severityFromDamageScore(Math.max(damageScore, tamperScore));

  const metadata = {
    capturedBeforeDisputeOpen: params.evidence.createdAt < params.evidence.dispute.createdAt,
    baselineEvidenceCount: baselineEvidence.length,
    fileHashReusedCount: historicalReuseCount,
    isExactStageMatch,
    baselineTrackingCodes: [...baselineTracking].slice(0, 10),
    currentTrackingCodes: currentTracking,
  };

  const confidence = clamp(
    Math.round(
      35 +
        (isExactStageMatch ? 25 : 0) +
        Math.min(20, baselineEvidence.length * 3) +
        (currentTracking.length > 0 ? 10 : 0) +
        (params.evidence.fileType.startsWith("image/") ? 10 : 0)
    ),
    15,
    95
  );

  const summary =
    damageScore >= 70 || tamperScore >= 70
      ? "Strong visual damage/tamper indicators detected."
      : parcelMatchScore < 40
        ? "Weak parcel continuity versus pre-dispute evidence."
        : "No strong damage/tamper indicators detected from current evidence metadata.";

  return {
    confidence,
    parcelMatchScore,
    damageScore,
    tamperScore,
    labelConsistencyScore,
    duplicateReuseScore,
    likelyChangeStage,
    damageSeverity,
    summary,
    findings: {
      signals: {
        damageKeywordsScore: rawDamageScore,
        tamperKeywordsScore: rawTamperScore,
        intactKeywordsScore: intactSignal,
      },
      timeline: metadata,
    } as Prisma.InputJsonValue,
  };
}

async function recomputeDisputeVisionSummary(disputeId: string) {
  const dispute = await db.dispute.findUnique({
    where: { id: disputeId },
    include: {
      escrow: {
        select: { id: true, title: true, buyerId: true, sellerId: true },
      },
      evidence: {
        include: { visionAnalysis: true },
      },
      visionSummary: true,
    },
  });
  if (!dispute) return null;

  const analyses = dispute.evidence
    .map((item) => item.visionAnalysis)
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  if (analyses.length === 0) {
    return db.disputeVisionSummary.upsert({
      where: { disputeId },
      create: { disputeId, status: "PENDING", summary: "Awaiting evidence analysis." },
      update: { status: "PENDING", summary: "Awaiting evidence analysis." },
    });
  }

  const completed = analyses.filter((item) => item.status === "COMPLETED");
  const failed = analyses.filter((item) => item.status === "FAILED");
  if (completed.length === 0 && failed.length > 0) {
    return db.disputeVisionSummary.upsert({
      where: { disputeId },
      create: {
        disputeId,
        status: "FAILED",
        summary: "Vision analysis failed for all available evidence items.",
      },
      update: {
        status: "FAILED",
        summary: "Vision analysis failed for all available evidence items.",
      },
    });
  }
  if (completed.length === 0) {
    return db.disputeVisionSummary.upsert({
      where: { disputeId },
      create: {
        disputeId,
        status: "PROCESSING",
        summary: "Vision analysis is processing uploaded evidence.",
      },
      update: {
        status: "PROCESSING",
        summary: "Vision analysis is processing uploaded evidence.",
      },
    });
  }

  const average = (items: number[]) =>
    items.length === 0 ? 0 : Math.round(items.reduce((sum, value) => sum + value, 0) / items.length);

  const avgDamage = average(completed.map((item) => item.damageScore ?? 0));
  const avgTamper = average(completed.map((item) => item.tamperScore ?? 0));
  const avgLabel = average(completed.map((item) => item.labelConsistencyScore ?? 50));
  const avgParcelMatch = average(completed.map((item) => item.parcelMatchScore ?? 50));
  const avgConfidence = average(completed.map((item) => item.confidence ?? 0));
  const avgDuplicateReuse = average(completed.map((item) => item.duplicateReuseScore ?? 0));

  const plausibilityScore = clamp(
    Math.round(
      avgDamage * 0.45 +
        avgTamper * 0.3 +
        (100 - avgLabel) * 0.15 +
        (100 - avgParcelMatch) * 0.1
    ),
    0,
    100
  );

  const stageCounts = new Map<EvidenceCaptureStage, number>();
  for (const item of completed) {
    if (!item.likelyChangeStage) continue;
    stageCounts.set(item.likelyChangeStage, (stageCounts.get(item.likelyChangeStage) || 0) + 1);
  }
  const likelyChangeStage =
    [...stageCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] || "DISPUTE";

  const severity: VisionDamageSeverity =
    Math.max(avgDamage, avgTamper) >= 75
      ? "SEVERE"
      : Math.max(avgDamage, avgTamper) >= 40
        ? "MODERATE"
        : "LOW";

  const recommendation =
    plausibilityScore >= 70
      ? "REVIEW_BUYER_FAVORABLE"
      : plausibilityScore <= 35
        ? "REVIEW_SELLER_FAVORABLE"
        : "CASE_BY_CASE";

  const summary =
    recommendation === "REVIEW_BUYER_FAVORABLE"
      ? "Evidence trend suggests buyer complaint is plausible; prioritize tamper/damage verification."
      : recommendation === "REVIEW_SELLER_FAVORABLE"
        ? "Evidence trend suggests low visible damage/tamper; validate delivery continuity before final ruling."
        : "Mixed visual/timeline signals; keep case under manual adjudication.";

  const previousStatus = dispute.visionSummary?.status;
  const updated = await db.disputeVisionSummary.upsert({
    where: { disputeId },
    create: {
      disputeId,
      status: "COMPLETED",
      plausibilityScore,
      confidence: avgConfidence,
      likelyChangeStage,
      severity,
      summary,
      keySignals: {
        completedEvidence: completed.length,
        failedEvidence: failed.length,
        avgDamage,
        avgTamper,
        avgLabelConsistency: avgLabel,
        avgParcelMatch,
        avgDuplicateReuse,
      } as Prisma.InputJsonValue,
      recommendation: {
        code: recommendation,
        note: "Decision support only. Human adjudication required.",
      } as Prisma.InputJsonValue,
      processedAt: new Date(),
    },
    update: {
      status: "COMPLETED",
      plausibilityScore,
      confidence: avgConfidence,
      likelyChangeStage,
      severity,
      summary,
      keySignals: {
        completedEvidence: completed.length,
        failedEvidence: failed.length,
        avgDamage,
        avgTamper,
        avgLabelConsistency: avgLabel,
        avgParcelMatch,
        avgDuplicateReuse,
      } as Prisma.InputJsonValue,
      recommendation: {
        code: recommendation,
        note: "Decision support only. Human adjudication required.",
      } as Prisma.InputJsonValue,
      processedAt: new Date(),
    },
  });

  if (previousStatus !== "COMPLETED" && dispute.assignedAdminId) {
    await notifyUsers([
      {
        userId: dispute.assignedAdminId,
        type: "SYSTEM",
        title: "Vision analysis ready",
        message: `CV evidence insights are ready for dispute ${dispute.id.slice(0, 8)}.`,
        link: `/dashboard/admin/disputes/${dispute.id}`,
        metadata: {
          disputeId: dispute.id,
          escrowId: dispute.escrow.id,
          plausibilityScore,
          recommendation,
        },
      },
    ]);
  }

  return updated;
}

export async function markDisputeVisionPending(disputeId: string) {
  await db.disputeVisionSummary.upsert({
    where: { disputeId },
    create: {
      disputeId,
      status: "PENDING",
      summary: "Queued for vision analysis.",
    },
    update: {
      status: "PENDING",
      summary: "Queued for vision analysis.",
    },
  });
}

export async function queueEvidenceVisionAnalysis(params: {
  evidenceId: string;
  disputeId: string;
}) {
  await db.evidenceVisionAnalysis.upsert({
    where: { evidenceId: params.evidenceId },
    create: {
      evidenceId: params.evidenceId,
      status: "PENDING",
      modelVersion: VISION_MODEL_VERSION,
    },
    update: {
      status: "PENDING",
      error: null,
      modelVersion: VISION_MODEL_VERSION,
    },
  });
  await markDisputeVisionPending(params.disputeId);
}

export async function processPendingVisionAnalyses(options?: {
  limit?: number;
  disputeId?: string;
}) {
  const limit = options?.limit ?? 30;
  const pending = await db.evidenceVisionAnalysis.findMany({
    where: {
      status: "PENDING",
      ...(options?.disputeId
        ? {
            evidence: {
              disputeId: options.disputeId,
            },
          }
        : {}),
    },
    include: {
      evidence: {
        include: {
          dispute: {
            select: {
              id: true,
              escrowId: true,
              createdAt: true,
              reason: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let checked = 0;
  let completed = 0;
  let failed = 0;
  const touchedDisputeIds = new Set<string>();

  for (const job of pending) {
    checked += 1;
    const claim = await db.evidenceVisionAnalysis.updateMany({
      where: { id: job.id, status: "PENDING" },
      data: { status: "PROCESSING" },
    });
    if (claim.count !== 1) {
      continue;
    }

    try {
      const analysis = await analyzeEvidenceItem({
        evidence: {
          id: job.evidence.id,
          disputeId: job.evidence.disputeId,
          captureStage: job.evidence.captureStage,
          fileHash: job.evidence.fileHash,
          fileName: job.evidence.fileName,
          fileType: job.evidence.fileType,
          description: job.evidence.description,
          evidenceType: job.evidence.evidenceType,
          createdAt: job.evidence.createdAt,
          dispute: {
            id: job.evidence.dispute.id,
            escrowId: job.evidence.dispute.escrowId,
            createdAt: job.evidence.dispute.createdAt,
            reason: job.evidence.dispute.reason,
          },
        },
      });

      await db.evidenceVisionAnalysis.update({
        where: { id: job.id },
        data: {
          status: "COMPLETED",
          confidence: analysis.confidence,
          parcelMatchScore: analysis.parcelMatchScore,
          damageScore: analysis.damageScore,
          tamperScore: analysis.tamperScore,
          labelConsistencyScore: analysis.labelConsistencyScore,
          duplicateReuseScore: analysis.duplicateReuseScore,
          likelyChangeStage: analysis.likelyChangeStage,
          damageSeverity: analysis.damageSeverity,
          summary: analysis.summary,
          findings: analysis.findings,
          modelVersion: VISION_MODEL_VERSION,
          error: null,
          processedAt: new Date(),
        },
      });
      completed += 1;
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : "unknown";
      await db.evidenceVisionAnalysis.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          error: message,
          processedAt: new Date(),
        },
      });
      logger.error("Vision analysis failed for evidence", {
        evidenceId: job.evidence.id,
        disputeId: job.evidence.disputeId,
        error: message,
      });
    }

    touchedDisputeIds.add(job.evidence.disputeId);
  }

  for (const disputeId of touchedDisputeIds) {
    const summary = await recomputeDisputeVisionSummary(disputeId);
    const previousMeta = summary ? jsonObject(summary.keySignals as Prisma.JsonValue) : {};
    await db.disputeEvent.create({
      data: {
        disputeId,
        eventType: "STATUS_CHANGED",
        title: "Vision analysis updated",
        detail: summary?.summary || "Vision signal status updated.",
        metadata: {
          source: "vision_pipeline",
          status: summary?.status || "PENDING",
          plausibilityScore: summary?.plausibilityScore ?? null,
          confidence: summary?.confidence ?? null,
          keySignals: previousMeta,
        } as Prisma.InputJsonValue,
      },
    });
  }

  return {
    checked,
    completed,
    failed,
    touchedDisputes: touchedDisputeIds.size,
  };
}

export async function processDisputeVisionAnalyses(disputeId: string) {
  return processPendingVisionAnalyses({ limit: 40, disputeId });
}

export async function requeueEscrowVisionAnalyses(escrowId: string) {
  const disputes = await db.dispute.findMany({
    where: {
      escrowId,
      status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
    },
    include: {
      evidence: {
        select: { id: true },
      },
    },
  });

  let requeuedEvidence = 0;
  for (const dispute of disputes) {
    await markDisputeVisionPending(dispute.id);
    for (const evidence of dispute.evidence) {
      await queueEvidenceVisionAnalysis({
        evidenceId: evidence.id,
        disputeId: dispute.id,
      });
      requeuedEvidence += 1;
    }
  }

  return {
    disputes: disputes.length,
    evidence: requeuedEvidence,
  };
}
