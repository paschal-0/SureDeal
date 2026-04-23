import { computeEscrowFundingAmountKobo, computeEscrowPayoutAmountKobo } from "@/lib/escrow-pricing";
import { formatCurrency } from "@/lib/utils";

export interface EscrowInvoiceParticipant {
  name: string;
  email: string;
}

export interface EscrowInvoiceTransactionRow {
  id: string;
  date: string;
  type: string;
  amount: string;
  status: string;
  actor: string;
}

export interface EscrowInvoiceData {
  invoiceNumber: string;
  printedAt: string;
  createdAt: string;
  fundedAt: string;
  title: string;
  reference: string;
  status: string;
  category: string;
  currency: string;
  paymentMethod: string;
  paymentReference: string;
  buyer: EscrowInvoiceParticipant;
  seller: EscrowInvoiceParticipant;
  feePayerLabel: string;
  principalAmount: string;
  platformFee: string;
  buyerTotal: string;
  sellerPayout: string;
  transactions: EscrowInvoiceTransactionRow[];
}

type EscrowInvoiceSource = {
  id: string;
  title: string;
  status: string;
  category: string;
  currency: string;
  amount: bigint;
  fee: bigint;
  feePayer: "BUYER" | "SELLER";
  paymentMethod: string | null;
  paymentReference: string | null;
  createdAt: Date;
  fundedAt: Date | null;
  buyer: {
    name: string | null;
    email: string | null;
  };
  seller: {
    name: string | null;
    email: string | null;
  };
  transactions: Array<{
    id: string;
    createdAt: Date;
    type: string;
    status: string;
    amount: bigint;
    currency: string;
    user?: {
      name: string | null;
      email: string | null;
    } | null;
  }>;
};

export function formatInvoiceDateTime(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function toLabel(value: string) {
  return value.replaceAll("_", " ");
}

export function buildEscrowInvoiceData(escrow: EscrowInvoiceSource): EscrowInvoiceData {
  const buyerTotalPayment = computeEscrowFundingAmountKobo({
    amountKobo: escrow.amount,
    feeKobo: escrow.fee,
    feePayer: escrow.feePayer,
  });
  const sellerPayout = computeEscrowPayoutAmountKobo({
    amountKobo: escrow.amount,
    feeKobo: escrow.fee,
    feePayer: escrow.feePayer,
  });

  return {
    invoiceNumber: `INV-${escrow.id.slice(0, 8).toUpperCase()}`,
    printedAt: formatInvoiceDateTime(new Date()),
    createdAt: formatInvoiceDateTime(escrow.createdAt),
    fundedAt: escrow.fundedAt ? formatInvoiceDateTime(escrow.fundedAt) : "Pending",
    title: escrow.title,
    reference: `#${escrow.id.slice(0, 9).toUpperCase()}`,
    status: toLabel(escrow.status),
    category: toLabel(escrow.category),
    currency: escrow.currency,
    paymentMethod: escrow.paymentMethod ?? "Pending",
    paymentReference: escrow.paymentReference ?? "Pending",
    buyer: {
      name: escrow.buyer.name ?? "Buyer",
      email: escrow.buyer.email ?? "N/A",
    },
    seller: {
      name: escrow.seller.name ?? "Seller",
      email: escrow.seller.email ?? "N/A",
    },
    feePayerLabel: escrow.feePayer === "BUYER" ? "Buyer pays" : "Seller pays",
    principalAmount: formatCurrency(escrow.amount, escrow.currency),
    platformFee: formatCurrency(escrow.fee, escrow.currency),
    buyerTotal: formatCurrency(buyerTotalPayment, escrow.currency),
    sellerPayout: formatCurrency(sellerPayout, escrow.currency),
    transactions: escrow.transactions
      .slice()
      .reverse()
      .slice(0, 25)
      .map((transaction) => ({
        id: transaction.id,
        date: formatInvoiceDateTime(transaction.createdAt),
        type: toLabel(transaction.type),
        amount: formatCurrency(transaction.amount, transaction.currency),
        status: toLabel(transaction.status),
        actor: transaction.user?.name ?? transaction.user?.email ?? "System",
      })),
  };
}

export function buildEscrowInvoicePdfLines(invoice: EscrowInvoiceData) {
  return [
    "SureDeal Escrow Invoice",
    `Invoice: ${invoice.invoiceNumber}`,
    `Reference: ${invoice.reference}`,
    `Title: ${invoice.title}`,
    `Status: ${invoice.status}`,
    `Category: ${invoice.category}`,
    `Printed At: ${invoice.printedAt}`,
    `Created At: ${invoice.createdAt}`,
    `Funded At: ${invoice.fundedAt}`,
    `Payment Method: ${invoice.paymentMethod}`,
    `Payment Reference: ${invoice.paymentReference}`,
    "------------------------------------------------------------",
    `Buyer: ${invoice.buyer.name} (${invoice.buyer.email})`,
    `Seller: ${invoice.seller.name} (${invoice.seller.email})`,
    "------------------------------------------------------------",
    `Escrow Principal: ${invoice.principalAmount}`,
    `Platform Fee (${invoice.feePayerLabel}): ${invoice.platformFee}`,
    `Buyer Total Payment: ${invoice.buyerTotal}`,
    `Seller Payout: ${invoice.sellerPayout}`,
    "------------------------------------------------------------",
    "Recent Transactions",
    ...(
      invoice.transactions.length === 0
        ? ["No transactions recorded yet."]
        : invoice.transactions.map(
            (transaction) =>
              `${transaction.date} | ${transaction.type} | ${transaction.amount} | ${transaction.status} | ${transaction.actor}`
          )
    ),
  ];
}

