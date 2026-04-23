import { DisputeReason, DisputeRiskLevel } from "@prisma/client";
import { getDisputeEvidenceTypeCodes } from "./dispute-evidence";

export type DisputeDecisionRecommendation =
  | "RESOLVED_BUYER"
  | "RESOLVED_SELLER"
  | "CASE_BY_CASE";

export interface EvidenceRequirement {
  code: string;
  label: string;
  required: boolean;
  description: string;
}

export interface DisputePlaybook {
  key: string;
  title: string;
  reason: DisputeReason;
  recommendedDecision: DisputeDecisionRecommendation;
  reviewerChecks: string[];
  evidenceRequirements: EvidenceRequirement[];
}

const PLAYBOOKS: Record<DisputeReason, DisputePlaybook> = {
  NON_DELIVERY: {
    key: "non_delivery_v1",
    title: "Non-delivery adjudication",
    reason: "NON_DELIVERY",
    recommendedDecision: "RESOLVED_BUYER",
    reviewerChecks: [
      "Validate delivery timeline and promised delivery date",
      "Verify courier/tracking artifacts",
      "Confirm communication attempts between parties",
    ],
    evidenceRequirements: [
      {
        code: "ORDER_PROOF",
        label: "Order proof",
        required: true,
        description: "Invoice, receipt, or order confirmation",
      },
      {
        code: "DELIVERY_TRACKING",
        label: "Delivery tracking",
        required: true,
        description: "Courier status or dispatch proof",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: true,
        description: "Conversation history for delivery follow-up",
      },
      {
        code: "SUPPORTING_MEDIA",
        label: "Supporting media",
        required: false,
        description: "Optional screenshots or supporting attachments",
      },
    ],
  },
  NOT_AS_DESCRIBED: {
    key: "not_as_described_v1",
    title: "Not-as-described adjudication",
    reason: "NOT_AS_DESCRIBED",
    recommendedDecision: "CASE_BY_CASE",
    reviewerChecks: [
      "Compare listing/specification against delivered item",
      "Check acceptance/rejection timeline",
      "Validate whether remediation was offered",
    ],
    evidenceRequirements: [
      {
        code: "LISTING_SNAPSHOT",
        label: "Listing snapshot",
        required: true,
        description: "Description/specification originally agreed",
      },
      {
        code: "DELIVERY_PROOF",
        label: "Delivery proof",
        required: true,
        description: "Proof item was delivered to buyer",
      },
      {
        code: "ITEM_CONDITION_MEDIA",
        label: "Item condition media",
        required: true,
        description: "Photos/video showing mismatch",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: false,
        description: "Negotiation and remediation attempts",
      },
    ],
  },
  DAMAGED: {
    key: "damaged_item_v1",
    title: "Damaged item adjudication",
    reason: "DAMAGED",
    recommendedDecision: "CASE_BY_CASE",
    reviewerChecks: [
      "Inspect packaging and item-condition evidence",
      "Check transfer-of-risk point in delivery",
      "Review seller disclosure on condition",
    ],
    evidenceRequirements: [
      {
        code: "DELIVERY_PROOF",
        label: "Delivery proof",
        required: true,
        description: "Courier confirmation and handover details",
      },
      {
        code: "DAMAGE_MEDIA",
        label: "Damage media",
        required: true,
        description: "Photos/video of damaged product",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: true,
        description: "Conversation around condition and complaint",
      },
      {
        code: "TECHNICAL_REPORT",
        label: "Technical report",
        required: false,
        description: "Optional service center or expert report",
      },
    ],
  },
  FRAUD: {
    key: "fraud_claim_v1",
    title: "Fraud-risk adjudication",
    reason: "FRAUD",
    recommendedDecision: "RESOLVED_BUYER",
    reviewerChecks: [
      "Check account-risk indicators and prior incidents",
      "Verify identity and ownership claims",
      "Review communication and document authenticity",
    ],
    evidenceRequirements: [
      {
        code: "IDENTITY_PROOF",
        label: "Identity proof",
        required: true,
        description: "Government ID or KYC-linked identity evidence",
      },
      {
        code: "TRANSACTION_PROOF",
        label: "Transaction proof",
        required: true,
        description: "Payment proof and chronology",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: true,
        description: "Conversation history showing potential fraud pattern",
      },
      {
        code: "EXTERNAL_PROOF",
        label: "External proof",
        required: false,
        description: "Third-party validation artifacts",
      },
    ],
  },
  CHARGEBACK: {
    key: "chargeback_claim_v1",
    title: "Chargeback adjudication",
    reason: "CHARGEBACK",
    recommendedDecision: "RESOLVED_SELLER",
    reviewerChecks: [
      "Check provider chargeback status and reason code",
      "Validate fulfillment and acceptance records",
      "Confirm policy compliance for seller payout",
    ],
    evidenceRequirements: [
      {
        code: "PROVIDER_NOTICE",
        label: "Provider notice",
        required: true,
        description: "Chargeback event from payment provider",
      },
      {
        code: "DELIVERY_PROOF",
        label: "Delivery proof",
        required: true,
        description: "Shipment or fulfillment confirmation",
      },
      {
        code: "ACCEPTANCE_PROOF",
        label: "Acceptance proof",
        required: true,
        description: "Buyer acceptance or usage confirmation",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: false,
        description: "Conversation around dispute/chargeback",
      },
    ],
  },
  OTHER: {
    key: "general_dispute_v1",
    title: "General dispute adjudication",
    reason: "OTHER",
    recommendedDecision: "CASE_BY_CASE",
    reviewerChecks: [
      "Classify the issue into closest policy bucket",
      "Ensure both parties supplied baseline evidence",
      "Require documented rationale for final decision",
    ],
    evidenceRequirements: [
      {
        code: "ORDER_PROOF",
        label: "Order proof",
        required: true,
        description: "Proof of agreed transaction",
      },
      {
        code: "CHAT_LOG",
        label: "Communication log",
        required: true,
        description: "Conversation record between parties",
      },
      {
        code: "SUPPORTING_MEDIA",
        label: "Supporting media",
        required: false,
        description: "Additional documents, screenshots, photos, or links",
      },
    ],
  },
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function mapRiskLevel(score: number): DisputeRiskLevel {
  if (score >= 80) return "CRITICAL";
  if (score >= 60) return "HIGH";
  if (score >= 30) return "MEDIUM";
  return "LOW";
}

export function getDisputePlaybook(reason: DisputeReason): DisputePlaybook {
  return PLAYBOOKS[reason] || PLAYBOOKS.OTHER;
}

export function getDisputeEvidenceChecklist(reason: DisputeReason) {
  const playbook = getDisputePlaybook(reason);
  const required = playbook.evidenceRequirements
    .filter((item) => item.required)
    .map((item) => item.code);

  return {
    version: "v1",
    playbookKey: playbook.key,
    requirements: playbook.evidenceRequirements,
    required,
  };
}

export function getAllowedEvidenceTypeCodes() {
  const policyCodes = new Set(
    Object.values(PLAYBOOKS).flatMap((playbook) =>
      playbook.evidenceRequirements.map((item) => item.code)
    )
  );
  for (const code of getDisputeEvidenceTypeCodes()) {
    policyCodes.add(code);
  }
  return [...policyCodes];
}

export function scoreEvidenceCompleteness(params: {
  reason: DisputeReason;
  uploadedEvidenceTypes: string[];
}) {
  const checklist = getDisputeEvidenceChecklist(params.reason);
  const uploaded = new Set(params.uploadedEvidenceTypes.map((value) => value.trim().toUpperCase()));
  const required = checklist.required;
  if (required.length === 0) {
    return {
      score: 100,
      missingRequired: [] as string[],
    };
  }

  const missingRequired = required.filter((code) => !uploaded.has(code));
  const covered = required.length - missingRequired.length;
  const score = clamp(Math.round((covered / required.length) * 100), 0, 100);

  return {
    score,
    missingRequired,
  };
}

export function computeDisputeRiskScore(params: {
  escrowAmountKobo: bigint;
  openedByAccountAgeDays: number;
  openedByKycVerified: boolean;
  openedByPriorDisputes: number;
  counterpartyPriorDisputes: number;
  counterpartyKycVerified: boolean;
}) {
  let score = 0;
  const factors: string[] = [];

  const amountNaira = Number(params.escrowAmountKobo) / 100;
  if (amountNaira >= 500_000) {
    score += 28;
    factors.push("high_amount");
  } else if (amountNaira >= 100_000) {
    score += 14;
    factors.push("mid_amount");
  }

  if (params.openedByAccountAgeDays <= 14) {
    score += 20;
    factors.push("new_account");
  } else if (params.openedByAccountAgeDays <= 60) {
    score += 10;
    factors.push("young_account");
  }

  if (!params.openedByKycVerified) {
    score += 15;
    factors.push("opener_kyc_unverified");
  }

  if (!params.counterpartyKycVerified) {
    score += 8;
    factors.push("counterparty_kyc_unverified");
  }

  if (params.openedByPriorDisputes >= 3) {
    score += 14;
    factors.push("repeat_opener_disputes");
  } else if (params.openedByPriorDisputes >= 1) {
    score += 6;
    factors.push("opener_prior_dispute");
  }

  if (params.counterpartyPriorDisputes >= 5) {
    score += 12;
    factors.push("counterparty_high_disputes");
  } else if (params.counterpartyPriorDisputes >= 2) {
    score += 5;
    factors.push("counterparty_prior_dispute");
  }

  score = clamp(score, 0, 100);
  const level = mapRiskLevel(score);
  const queueTier = level === "CRITICAL" || level === "HIGH" ? "SENIOR_REVIEW" : "STANDARD";

  return {
    score,
    level,
    queueTier,
    factors,
  };
}

export function buildDisputeSlaSchedule(now = new Date()) {
  const firstResponseDueAt = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const evidenceDueAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const resolutionDueAt = new Date(now.getTime() + 72 * 60 * 60 * 1000);

  return {
    openedAt: now,
    firstResponseDueAt,
    evidenceDueAt,
    resolutionDueAt,
  };
}

export function isDecisionAlignedToPlaybook(params: {
  reason: DisputeReason;
  decision: "RESOLVED_BUYER" | "RESOLVED_SELLER";
}) {
  const playbook = getDisputePlaybook(params.reason);
  if (playbook.recommendedDecision === "CASE_BY_CASE") {
    return true;
  }
  return playbook.recommendedDecision === params.decision;
}
