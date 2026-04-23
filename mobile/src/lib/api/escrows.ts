import type {
  CreateEscrowResponse,
  EscrowEvidenceListResponse,
  EscrowEvidenceUploadResponse,
  EscrowDetailResponse,
  EscrowListResponse,
  FundEscrowResponse,
  VerifyCounterpartyResponse,
} from "../../types/domain";
import type { EscrowStatus } from "../../types/enums";
import { downloadFileToLocal } from "./download";

export type AuthorizedFetch = <T>(path: string, init?: RequestInit) => Promise<T>;

interface ListEscrowsOptions {
  page?: number;
  limit?: number;
  status?: EscrowStatus;
  q?: string;
}

function buildQuery(options: ListEscrowsOptions) {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.status) params.set("status", options.status);
  if (options.q?.trim()) params.set("q", options.q.trim());
  const qs = params.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export async function listEscrows(
  authorizedFetch: AuthorizedFetch,
  options: ListEscrowsOptions = {}
) {
  return authorizedFetch<EscrowListResponse>(`/api/escrows${buildQuery(options)}`);
}

interface VerifyCounterpartyInput {
  email: string;
  initiatorRole?: "BUYER" | "SELLER";
  amountNgn?: number;
}

export async function verifyCounterparty(
  authorizedFetch: AuthorizedFetch,
  input: VerifyCounterpartyInput
) {
  return authorizedFetch<VerifyCounterpartyResponse>("/api/escrows/verify-counterparty", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

interface CreateEscrowInput {
  title: string;
  description?: string;
  amount: number;
  currency?: "NGN";
  category: "PRODUCT" | "SERVICE" | "VEHICLE" | "PROPERTY" | "DIGITAL_GOODS" | "OTHER";
  initiatorRole?: "BUYER" | "SELLER";
  counterpartyEmail: string;
  inspectionPeriod?: number;
}

export async function createEscrow(
  authorizedFetch: AuthorizedFetch,
  input: CreateEscrowInput
) {
  return authorizedFetch<CreateEscrowResponse>("/api/escrows", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function getEscrowDetail(authorizedFetch: AuthorizedFetch, escrowId: string) {
  return authorizedFetch<EscrowDetailResponse>(`/api/escrows/${encodeURIComponent(escrowId)}`);
}

export async function fundEscrow(authorizedFetch: AuthorizedFetch, escrowId: string) {
  return authorizedFetch<FundEscrowResponse>(
    `/api/escrows/${encodeURIComponent(escrowId)}/fund`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    }
  );
}

export async function markDelivered(authorizedFetch: AuthorizedFetch, escrowId: string) {
  return authorizedFetch<{ message: string }>(`/api/escrows/${encodeURIComponent(escrowId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "mark_delivered" }),
  });
}

export async function confirmDelivery(authorizedFetch: AuthorizedFetch, escrowId: string) {
  return authorizedFetch<{ message: string }>(`/api/escrows/${encodeURIComponent(escrowId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "confirm_delivery" }),
  });
}

export async function openDispute(
  authorizedFetch: AuthorizedFetch,
  escrowId: string,
  input: { reason: string; description: string }
) {
  return authorizedFetch<{ message: string; dispute: { id: string } }>(
    `/api/escrows/${encodeURIComponent(escrowId)}/dispute`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }
  );
}

export async function listEscrowEvidence(
  authorizedFetch: AuthorizedFetch,
  escrowId: string
) {
  return authorizedFetch<EscrowEvidenceListResponse>(
    `/api/escrows/${encodeURIComponent(escrowId)}/evidence`
  );
}

export async function uploadEscrowEvidence(
  authorizedFetch: AuthorizedFetch,
  escrowId: string,
  input: {
    file: { uri: string; name: string; type: string };
    evidenceType?: string;
    captureStage?: string;
    description?: string;
    capturedAtIso?: string;
  }
) {
  const formData = new FormData();
  formData.append("file", {
    uri: input.file.uri,
    name: input.file.name,
    type: input.file.type,
  } as unknown as Blob);

  if (input.evidenceType) formData.append("evidenceType", input.evidenceType);
  if (input.captureStage) formData.append("captureStage", input.captureStage);
  if (input.description) formData.append("description", input.description);
  if (input.capturedAtIso) formData.append("capturedAt", input.capturedAtIso);

  formData.append(
    "captureContext",
    JSON.stringify({
      source: "mobile",
      capturedBy: "user",
      capturedAtDeviceIso: new Date().toISOString(),
    })
  );

  return authorizedFetch<EscrowEvidenceUploadResponse>(
    `/api/escrows/${encodeURIComponent(escrowId)}/evidence`,
    { method: "POST", body: formData }
  );
}

export async function downloadEscrowEvidenceToLocal(input: {
  escrowId: string;
  evidenceId: string;
  fileName: string;
  accessToken: string | null;
  refreshAccessToken?: () => Promise<string | null>;
}) {
  return downloadFileToLocal({
    downloadUrl: `/api/escrows/${encodeURIComponent(input.escrowId)}/evidence/${encodeURIComponent(
      input.evidenceId
    )}/download`,
    fileName: input.fileName,
    accessToken: input.accessToken,
    refreshAccessToken: input.refreshAccessToken,
  });
}

export async function downloadEscrowInvoiceToLocal(input: {
  escrowId: string;
  fileName?: string;
  accessToken: string | null;
  refreshAccessToken?: () => Promise<string | null>;
}) {
  return downloadFileToLocal({
    downloadUrl: `/api/escrows/${encodeURIComponent(input.escrowId)}/invoice?format=pdf`,
    fileName: input.fileName || `escrow-${input.escrowId}-summary.pdf`,
    accessToken: input.accessToken,
    refreshAccessToken: input.refreshAccessToken,
  });
}
