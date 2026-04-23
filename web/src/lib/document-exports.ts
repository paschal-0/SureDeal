import { createHash } from "crypto";
import { formatCurrency } from "@/lib/utils";

export function labelize(value: string | null | undefined) {
  if (!value) return "N/A";
  return value.replaceAll("_", " ");
}

export function sanitizeExportFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function formatDocumentDateTime(value: Date | string | null | undefined) {
  if (!value) return "N/A";
  const dateValue = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(dateValue.getTime())) return "N/A";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dateValue);
}

export interface TransactionReceiptParty {
  id?: string;
  name: string;
  email: string;
}

export interface TransactionReceiptData {
  docId: string;
  generatedAt: string;
  transactionId: string;
  reference: string;
  externalRef: string | null;
  type: string;
  status: string;
  currency: string;
  amount: string;
  description: string;
  actor: TransactionReceiptParty;
  counterparty: TransactionReceiptParty | null;
  escrow: {
    id: string;
    title: string;
    status: string;
  } | null;
  checksum: string;
}

export function buildTransactionReceiptPdfLines(receipt: TransactionReceiptData) {
  const lines = [
    "SureDeal Payment Receipt",
    `Document ID: ${receipt.docId}`,
    `Generated At: ${receipt.generatedAt}`,
    `Transaction ID: ${receipt.transactionId}`,
    `Reference: ${receipt.reference}`,
    `External Reference: ${receipt.externalRef || "N/A"}`,
    `Type: ${receipt.type}`,
    `Status: ${receipt.status}`,
    `Amount: ${receipt.amount}`,
    `Description: ${receipt.description}`,
    "------------------------------------------------------------",
    `Actor: ${receipt.actor.name} (${receipt.actor.email})`,
  ];

  if (receipt.counterparty) {
    lines.push(
      `Counterparty: ${receipt.counterparty.name} (${receipt.counterparty.email})`
    );
  }

  if (receipt.escrow) {
    lines.push(
      `Escrow: ${receipt.escrow.title} (#${receipt.escrow.id.slice(0, 9).toUpperCase()})`,
      `Escrow Status: ${receipt.escrow.status}`
    );
  }

  lines.push(
    "------------------------------------------------------------",
    `Verification Checksum: ${receipt.checksum}`,
    "Verify at suredeal.com/verify-doc"
  );

  return lines;
}

export interface DisputeReportData {
  docId: string;
  generatedAt: string;
  disputeId: string;
  status: string;
  reason: string;
  outcome: string;
  summary: string;
  escrow: {
    id: string;
    title: string;
    amount: string;
    status: string;
  };
  parties: {
    openedBy: string;
    counterparty: string;
    assignedAdmin: string;
  };
  rationale: string;
  evidence: Array<{
    id: string;
    fileName: string;
    fileType: string;
    uploadedAt: string;
    cvStatus: string | null;
    damageScore: number | null;
    tamperScore: number | null;
  }>;
  timeline: Array<{
    label: string;
    at: string;
  }>;
  checksum: string;
}

export function buildDisputeOutcome(params: {
  status: string;
  adminDecision?: string | null;
  reason?: string | null;
}) {
  if (
    params.adminDecision === "REFUND_TO_BUYER" ||
    params.status === "RESOLVED_BUYER"
  ) {
    return {
      outcome: "Full Refund to Buyer",
      summary:
        "Decision favors the buyer after dispute review and evidence validation.",
    };
  }

  if (
    params.adminDecision === "RELEASE_TO_SELLER" ||
    params.status === "RESOLVED_SELLER"
  ) {
    return {
      outcome: "Release to Seller",
      summary: "Decision favors the seller after dispute review.",
    };
  }

  if (params.adminDecision === "SPLIT_SETTLEMENT") {
    return {
      outcome: "Split Settlement",
      summary:
        "Case resolved with partial allocation to both parties based on verified conditions.",
    };
  }

  if (params.status === "CLOSED") {
    return {
      outcome: "Case Closed",
      summary: "Dispute lifecycle has been closed.",
    };
  }

  return {
    outcome: "Decision Pending",
    summary: `Dispute is ${labelize(params.status).toLowerCase()} (${labelize(params.reason).toLowerCase()}).`,
  };
}

export function buildDisputeReportPdfLines(report: DisputeReportData) {
  const lines = [
    "SureDeal Dispute Resolution Report",
    `Document ID: ${report.docId}`,
    `Generated At: ${report.generatedAt}`,
    `Dispute ID: ${report.disputeId}`,
    `Status: ${report.status}`,
    `Reason: ${report.reason}`,
    `Outcome: ${report.outcome}`,
    `Summary: ${report.summary}`,
    "------------------------------------------------------------",
    `Escrow: ${report.escrow.title} (#${report.escrow.id.slice(0, 9).toUpperCase()})`,
    `Escrow Amount: ${report.escrow.amount}`,
    `Escrow Status: ${report.escrow.status}`,
    `Opened By: ${report.parties.openedBy}`,
    `Counterparty: ${report.parties.counterparty}`,
    `Assigned Admin: ${report.parties.assignedAdmin}`,
    "------------------------------------------------------------",
    "Final Rationale",
    report.rationale,
    "------------------------------------------------------------",
    "Evidence Summary",
  ];

  if (report.evidence.length === 0) {
    lines.push("No evidence uploaded.");
  } else {
    lines.push(
      ...report.evidence.map(
        (item) =>
          `${item.uploadedAt} | ${item.fileName} | ${item.fileType} | CV=${item.cvStatus || "N/A"} | damage=${item.damageScore ?? "N/A"} | tamper=${item.tamperScore ?? "N/A"}`
      )
    );
  }

  lines.push("------------------------------------------------------------", "Timeline");
  lines.push(...report.timeline.map((entry) => `${entry.at} | ${entry.label}`));
  lines.push(
    "------------------------------------------------------------",
    `Verification Checksum: ${report.checksum}`,
    "Verify at suredeal.com/verify-doc"
  );

  return lines;
}

export interface GovernanceExportData {
  docId: string;
  generatedAt: string;
  lookbackHours: number;
  actor: string;
  healthState: string;
  openIncidents: number;
  totalLogs: number;
  confidence: number;
  checksum: string;
  logs: Array<{
    id: string;
    timestamp: string;
    actorId: string;
    actorLabel: string;
    action: string;
    target: string;
    reasonHash: string;
  }>;
}

export function computeGovernanceConfidence(logCount: number, openIncidents: number) {
  const baseline = 99.2;
  const rowBoost = Math.min(0.78, logCount * 0.01);
  const incidentPenalty = Math.min(0.45, openIncidents * 0.03);
  return Math.max(95, Math.min(99.98, baseline + rowBoost - incidentPenalty));
}

export function hashGovernanceReason(input: {
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAtIso: string;
}) {
  const digest = createHash("sha256")
    .update(`${input.action}:${input.targetType || ""}:${input.targetId || ""}:${input.createdAtIso}`)
    .digest("hex");
  return `#0x${digest.slice(0, 4)}...${digest.slice(-3)}`;
}

export function buildGovernanceExportPdfLines(payload: GovernanceExportData) {
  const lines = [
    "SureDeal Governance Activity Extract",
    `Document ID: ${payload.docId}`,
    `Generated At: ${payload.generatedAt}`,
    `Requested By: ${payload.actor}`,
    `Lookback Window: ${payload.lookbackHours} hours`,
    `System Health: ${payload.healthState}`,
    `Open Incidents: ${payload.openIncidents}`,
    `Extraction Confidence: ${payload.confidence.toFixed(2)}%`,
    `Total Governance Logs: ${payload.totalLogs}`,
    "------------------------------------------------------------",
    "Governance Feed",
  ];

  if (payload.logs.length === 0) {
    lines.push("No audit events found in selected window.");
  } else {
    lines.push(
      ...payload.logs.map(
        (log) =>
          `${log.timestamp} | ${log.actorId} | ${log.action} | ${log.target} | ${log.reasonHash}`
      )
    );
  }

  lines.push(
    "------------------------------------------------------------",
    `Verification Checksum: ${payload.checksum}`,
    "Internal Copy - Verify at suredeal.com/verify-doc"
  );

  return lines;
}

export function buildChecksum(input: string) {
  return createHash("sha256").update(input).digest("hex");
}

export function formatAmount(amount: bigint, currency = "NGN") {
  return formatCurrency(amount, currency);
}
