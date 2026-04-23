import type { TransactionsResponse } from "../../types/domain";
import type { TransactionStatus, TransactionType } from "../../types/enums";
import type { AuthorizedFetch } from "./escrows";

interface ListTransactionsOptions {
  page?: number;
  limit?: number;
  type?: TransactionType;
  status?: TransactionStatus;
  escrowId?: string;
}

function buildQuery(options: ListTransactionsOptions) {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.type) params.set("type", options.type);
  if (options.status) params.set("status", options.status);
  if (options.escrowId) params.set("escrowId", options.escrowId);
  const qs = params.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export async function listTransactions(
  authorizedFetch: AuthorizedFetch,
  options: ListTransactionsOptions = {}
) {
  return authorizedFetch<TransactionsResponse>(
    `/api/transactions${buildQuery(options)}`
  );
}

