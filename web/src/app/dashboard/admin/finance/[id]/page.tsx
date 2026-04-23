import Link from "next/link";
import { redirect } from "next/navigation";
import { KycStatus, Prisma, TransactionStatus } from "@prisma/client";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Link2,
  Search,
  Settings,
  Shield,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { AdminFinanceExceptionActions } from "./exception-actions-client";

function formatAmountWithDollar(amountInKobo: bigint | number, currency: string) {
  return formatCurrency(amountInKobo, currency).replace(/^\D+/, "$");
}

function parseExceptionReason(transaction: {
  description: string | null;
  metadata: Prisma.JsonValue | null;
}) {
  const direct = transaction.description?.trim();
  if (direct) return direct;

  const md = transaction.metadata;
  if (!md || typeof md !== "object" || Array.isArray(md)) {
    return "Exception under investigation";
  }

  const record = md as Record<string, unknown>;
  const candidates = ["reason", "error", "message", "providerMessage", "providerError"];
  for (const key of candidates) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "Exception under investigation";
}

function metadataRecord(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readString(record: Record<string, unknown>, keys: string[], fallback: string) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function readNumber(record: Record<string, unknown>, keys: string[], fallback: number) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function toUtcStamp(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(value);
}

function flagState(flagged: boolean) {
  return flagged
    ? {
        label: "FLAGGED",
        className: "text-[#BA1A1A]",
        icon: <AlertTriangle className="h-4 w-4" />,
      }
    : {
        label: "CLEAR",
        className: "text-[#006E2D]",
        icon: <CheckCircle2 className="h-4 w-4" />,
      };
}

export default async function AdminFinanceExceptionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "FINANCE_MANAGE")) redirect("/unauthorized");

  const { id } = await params;

  const transaction = await db.transaction.findUnique({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          kycStatus: true,
        },
      },
      escrow: {
        select: {
          id: true,
          title: true,
          status: true,
          buyerId: true,
          sellerId: true,
        },
      },
    },
  });

  if (!transaction) {
    redirect("/dashboard/admin/finance");
  }

  const reason = parseExceptionReason(transaction);
  const meta = metadataRecord(transaction.metadata);
  const providerMessage = readString(meta, ["providerMessage", "providerError", "message"], reason);
  const internalCategory = readString(meta, ["errorCode", "internalCategory", "category"], "UNKNOWN");
  const retryCount = readNumber(meta, ["retryCount", "retryAttempts", "attempt", "attempts"], 0);
  const lastAttemptAt = (() => {
    const candidate = readString(meta, ["lastAttemptAt", "attemptedAt"], "");
    if (!candidate) return transaction.updatedAt;
    const parsed = new Date(candidate);
    return Number.isNaN(parsed.getTime()) ? transaction.updatedAt : parsed;
  })();

  const upperReason = `${reason} ${providerMessage} ${internalCategory}`.toUpperCase();
  const sanctionsFlag = Boolean(meta.sanctionsHit) || /OFAC|SANCTION|AML/.test(upperReason);
  const routingFlag = /ROUTING|BANK_REJ|INVALID ROUTE/.test(upperReason);
  const accountMismatchFlag = /ACCOUNT MISMATCH|NAME MISMATCH|BENEFICIARY/.test(upperReason);

  const sanctionsState = flagState(sanctionsFlag);
  const routingState = flagState(routingFlag);
  const accountMismatchState = flagState(accountMismatchFlag);

  const kycState =
    transaction.user.kycStatus === KycStatus.VERIFIED
      ? {
          label: "VERIFIED",
          className: "text-[#006E2D]",
          icon: <CheckCircle2 className="h-4 w-4" />,
        }
      : {
          label: transaction.user.kycStatus,
          className: "text-[#BA1A1A]",
          icon: <AlertTriangle className="h-4 w-4" />,
        };

  const providerTraceId =
    readString(meta, ["traceId", "providerTraceId"], "") || `TRACE-${transaction.reference.slice(-8).toUpperCase()}`;

  const payloadForTrace = JSON.stringify(
    {
      transaction_ref: transaction.reference,
      external_ref: transaction.externalRef || null,
      escrow_id: transaction.escrowId,
      tx_type: transaction.type,
      status: transaction.status,
      error_code: internalCategory,
      retry_count: retryCount,
    },
    null,
    2
  );

  const displayUser = transaction.user.name || transaction.user.email;
  const healthScore = Math.max(
    62,
    Math.min(98, 96 - (transaction.status === TransactionStatus.FAILED ? 8 : 2) - retryCount)
  );

  return (
    <RoleScopedAdminShell
      role={session.user.role}
      title="Finance Exception Detail"
      subtitle="Resolve transaction exceptions with full provider trace and compliance context."
      activeHref="/dashboard/admin/finance"
    >
      <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <header className="sticky top-0 z-50 flex w-full items-center justify-between bg-[#F8FAF3] dark:bg-[#050813]/80 px-6 py-3 backdrop-blur-2xl">
        <div className="flex items-center gap-8">
          <span className="font-headline text-2xl font-bold">SureDeal</span>
          <div className="hidden items-center gap-6 md:flex">
            <Link href="/dashboard/admin/finance" className="text-sm font-bold text-[#006C52]">
              Dashboard
            </Link>
            <Link
              href="/dashboard/admin/audit"
              className="rounded-full px-3 py-1 text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
            >
              Analytics
            </Link>
            <Link
              href="/dashboard/escrows"
              className="rounded-full px-3 py-1 text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
            >
              Vault
            </Link>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button className="rounded-full p-2 transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5 text-[#006C52]" />
          </button>
          <button className="rounded-full p-2 transition-colors hover:bg-[#C8F542]/10">
            <Settings className="h-5 w-5 text-[#006C52]" />
          </button>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] text-xs font-bold">
            {(session.user.name?.[0] || "A").toUpperCase()}
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1440px] flex-col gap-12 px-6 py-12 lg:py-20">
        <section className="flex flex-col items-start justify-between gap-8 lg:flex-row">
          <div className="max-w-3xl">
            <div className="mb-4 flex items-center gap-3">
              <span className="rounded-full bg-[#FFDAD6] px-4 py-1 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#93000A]">
                Exception Detected
              </span>
              <span className="font-mono text-sm text-[#747963] dark:text-[#8B97B5]">Ref: {transaction.reference}</span>
            </div>

            <h1 className="mb-4 font-headline text-5xl font-extrabold tracking-tight">
              Transaction <span className="italic text-[#4F6600]">Resolution</span>
            </h1>
            <p className="text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              A {transaction.status === TransactionStatus.FAILED ? "critical" : "pending"} exception was
              triggered by the clearing provider. Manual intervention is required to proceed with{" "}
              {formatAmountWithDollar(transaction.amount, transaction.currency)} transfer for user{" "}
              {displayUser}.
            </p>
          </div>

          <div className="w-full rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] p-6 lg:w-96">
            <h3 className="mb-4 text-sm font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Risk & Compliance Flags
            </h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">KYC/AML Status</span>
                <span className={`inline-flex items-center gap-1 text-xs font-bold ${kycState.className}`}>
                  {kycState.icon}
                  {kycState.label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Sanctions</span>
                <span className={`inline-flex items-center gap-1 text-xs font-bold ${sanctionsState.className}`}>
                  {sanctionsState.icon}
                  {sanctionsState.label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Routing Format</span>
                <span className={`inline-flex items-center gap-1 text-xs font-bold ${routingState.className}`}>
                  {routingState.icon}
                  {routingState.label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Account Mismatch</span>
                <span className={`inline-flex items-center gap-1 text-xs font-bold ${accountMismatchState.className}`}>
                  {accountMismatchState.icon}
                  {accountMismatchState.label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Escrow Bond</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#4F6600]">
                  <Link2 className="h-4 w-4" />
                  {transaction.escrowId ? "LINKED" : "UNLINKED"}
                </span>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="relative overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] p-8 shadow-sm md:col-span-8">
            <div className="flex flex-col items-start justify-between gap-8 md:flex-row">
              <div className="flex-1">
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Primary Identity</p>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-5xl font-bold tracking-tight">
                    {formatAmountWithDollar(transaction.amount, transaction.currency)}
                  </span>
                  <span className="font-mono text-sm uppercase text-[#747963] dark:text-[#8B97B5]">{transaction.currency}</span>
                </div>

                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase text-[#747963] dark:text-[#8B97B5]">Originator</p>
                    <p className="font-headline text-2xl font-semibold tracking-tight md:text-lg">{displayUser}</p>
                    <p className="font-mono text-sm text-[#444935] dark:text-[#9EA8CC]">ID: {transaction.user.id.slice(0, 10).toUpperCase()}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-bold uppercase text-[#747963] dark:text-[#8B97B5]">Escrow Identifier</p>
                    <p className="font-headline text-2xl font-semibold tracking-tight md:text-lg">
                      {transaction.escrowId ? `SD-ESC-${transaction.escrowId.slice(-3).toUpperCase()}` : "Not Linked"}
                    </p>
                    <p className="font-mono text-sm text-[#444935] dark:text-[#9EA8CC]">
                      Status: {transaction.escrow?.status || "N/A"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex h-48 w-full flex-col justify-between rounded-3xl bg-gradient-to-br from-[#C8F542] to-[#73FCCF] p-6 text-[#566E00] md:w-48">
                <Shield className="h-7 w-7" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.2em]">Health Score</p>
                  <p className="font-mono text-4xl font-bold">{healthScore}%</p>
                </div>
              </div>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 border-t border-[#E7E9E2] pt-8 md:grid-cols-3">
              <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Network</p>
                <p className="font-headline text-lg font-bold">ACH Priority</p>
              </div>
              <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Frequency</p>
                <p className="font-headline text-lg font-bold">One-time</p>
              </div>
              <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Timestamp</p>
                <p className="font-headline text-lg font-bold">{toUtcStamp(transaction.createdAt)} UTC</p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227]/70 p-4 md:grid-cols-2">
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Internal Ref</p>
                <p className="font-mono text-sm font-semibold">{transaction.reference}</p>
              </div>
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Provider Ref</p>
                <p className="font-mono text-sm font-semibold">{transaction.externalRef || "Not Provided"}</p>
              </div>
            </div>
          </div>

          <div className="md:col-span-4">
            <div className="rounded-3xl bg-white dark:bg-[#111A42] p-8 shadow-sm">
              <h3 className="mb-6 font-headline text-2xl font-bold tracking-tight md:text-lg">Resolution Portal</h3>
              <AdminFinanceExceptionActions
                transactionId={transaction.id}
                escrowId={transaction.escrowId}
                transactionType={transaction.type as "PAYOUT" | "REFUND"}
                currentStatus={transaction.status}
              />
            </div>
          </div>

          {!transaction.escrowId ? (
            <div className="md:col-span-12">
              <EmptyStateCard
                variant="no-linked-data"
                title="No linked escrow context"
                description="This exception is not currently attached to an escrow record. Open transaction history to verify upstream references before retry."
                primaryAction={{ label: "Open Transactions", href: "/dashboard/transactions" }}
                secondaryAction={{ label: "Back to Exceptions", href: "/dashboard/admin/finance" }}
              />
            </div>
          ) : null}

          <div className="rounded-3xl bg-[#2E312D] p-8 text-[#F2F4ED] md:col-span-12">
            <div className="mb-8 flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#BA1A1A]">
                <Search className="h-6 w-6 text-white" />
              </div>
              <div>
                <h3 className="font-headline text-2xl font-bold tracking-tight md:text-xl">Provider Error Trace</h3>
                <p className="text-sm text-[#E1E3DD]/70">Trace ID: {providerTraceId}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/20 p-6 font-mono text-sm leading-relaxed">
              <p className="mb-2 text-[#ff5a5a]">
                [ERROR] {toUtcStamp(lastAttemptAt)} UTC: Transaction Validation Failed
              </p>
              <p className="text-[#E1E3DD]/90">
                <span className="text-[#ABD61F]">Source:</span> PL_CORE_GATEWAY_V4
              </p>
              <p className="text-[#E1E3DD]/90">
                <span className="text-[#ABD61F]">Message:</span>{" "}
                <span className="font-bold underline decoration-[#ff5a5a] underline-offset-4">{providerMessage}</span>
              </p>
              <p className="mt-4 text-[#E1E3DD]/90">
                <span className="text-[#ABD61F]">Internal Category:</span> {internalCategory}
              </p>
              <p className="text-[#E1E3DD]/90">
                <span className="text-[#ABD61F]">Retry Count:</span> {retryCount}
              </p>
              <p className="mt-4 text-[#E1E3DD]/90">
                <span className="text-[#ABD61F]">Payload:</span>
              </p>
              <pre className="mt-2 whitespace-pre-wrap text-[#E1E3DD]/90">{payloadForTrace}</pre>
            </div>

            <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/40">
                Last Attempt: {toUtcStamp(lastAttemptAt)} UTC
              </p>
              <div className="flex gap-4">
                <button type="button" className="text-sm font-bold text-[#ABD61F] transition-colors hover:underline">
                  Copy Trace Data
                </button>
                <button type="button" className="text-sm font-bold text-[#ABD61F] transition-colors hover:underline">
                  View Provider Docs
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
      </div>
    </RoleScopedAdminShell>
  );
}


