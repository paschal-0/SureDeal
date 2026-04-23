import { describe, expect, it } from "vitest";
import {
  computeDisputeRiskScore,
  getDisputeEvidenceChecklist,
  getDisputePlaybook,
  isDecisionAlignedToPlaybook,
  scoreEvidenceCompleteness,
} from "./dispute-policy";

describe("dispute policy", () => {
  it("returns playbook and checklist for reason", () => {
    const playbook = getDisputePlaybook("NON_DELIVERY");
    const checklist = getDisputeEvidenceChecklist("NON_DELIVERY");

    expect(playbook.key).toBe("non_delivery_v1");
    expect(checklist.required.length).toBeGreaterThan(0);
  });

  it("scores evidence completeness using required checklist items", () => {
    const result = scoreEvidenceCompleteness({
      reason: "NON_DELIVERY",
      uploadedEvidenceTypes: ["ORDER_PROOF", "DELIVERY_TRACKING"],
    });

    expect(result.score).toBeLessThan(100);
    expect(result.missingRequired).toContain("CHAT_LOG");
  });

  it("computes risk score and queue tier", () => {
    const risk = computeDisputeRiskScore({
      escrowAmountKobo: BigInt(25_000_000),
      openedByAccountAgeDays: 4,
      openedByKycVerified: false,
      openedByPriorDisputes: 3,
      counterpartyPriorDisputes: 2,
      counterpartyKycVerified: true,
    });

    expect(risk.score).toBeGreaterThanOrEqual(60);
    expect(["HIGH", "CRITICAL"]).toContain(risk.level);
    expect(risk.queueTier).toBe("SENIOR_REVIEW");
  });

  it("validates decision alignment to playbook recommendation", () => {
    expect(
      isDecisionAlignedToPlaybook({
        reason: "NON_DELIVERY",
        decision: "RESOLVED_BUYER",
      })
    ).toBe(true);
    expect(
      isDecisionAlignedToPlaybook({
        reason: "CHARGEBACK",
        decision: "RESOLVED_BUYER",
      })
    ).toBe(false);
  });
});
