import { downloadFileToLocal } from "./download";

export async function downloadTransactionReceiptToLocal(input: {
  transactionId: string;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
}) {
  return downloadFileToLocal({
    downloadUrl: `/api/transactions/${encodeURIComponent(input.transactionId)}/receipt?format=pdf`,
    fileName: `${input.transactionId.slice(0, 10).toUpperCase()}-payment-receipt.pdf`,
    accessToken: input.accessToken,
    refreshAccessToken: input.refreshAccessToken,
  });
}

export async function downloadDisputeReportToLocal(input: {
  disputeId: string;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
}) {
  return downloadFileToLocal({
    downloadUrl: `/api/disputes/${encodeURIComponent(input.disputeId)}/report?format=pdf`,
    fileName: `${input.disputeId.slice(0, 10).toUpperCase()}-dispute-report.pdf`,
    accessToken: input.accessToken,
    refreshAccessToken: input.refreshAccessToken,
  });
}

export async function downloadGovernanceExportToLocal(input: {
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
  lookbackHours?: number;
}) {
  const lookbackHours =
    typeof input.lookbackHours === "number" && Number.isFinite(input.lookbackHours)
      ? Math.min(Math.max(input.lookbackHours, 1), 24 * 7)
      : 24;

  return downloadFileToLocal({
    downloadUrl: `/api/admin/compliance/report/governance/export?format=pdf&lookbackHours=${lookbackHours}`,
    fileName: `governance-extract-${new Date().toISOString().slice(0, 10)}.pdf`,
    accessToken: input.accessToken,
    refreshAccessToken: input.refreshAccessToken,
  });
}
