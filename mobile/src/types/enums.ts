export const ESCROW_STATUSES = [
  "CREATED",
  "AWAITING_PAYMENT",
  "FUNDED",
  "DELIVERED",
  "COMPLETED",
  "DISPUTED",
  "RESOLVED_RELEASE",
  "RESOLVED_REFUND",
  "SETTLED",
  "REFUNDED",
  "EXPIRED",
  "CANCELLED",
] as const;

export type EscrowStatus = (typeof ESCROW_STATUSES)[number];

export const TRANSACTION_TYPES = [
  "FUNDING",
  "RELEASE",
  "REFUND",
  "FEE",
  "PAYOUT",
  "REVERSAL",
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = ["PENDING", "COMPLETED", "FAILED", "REVERSED"] as const;

export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

