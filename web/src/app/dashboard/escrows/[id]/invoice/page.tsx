import { createHash } from "crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Landmark,
  MapPin,
  QrCode,
  Shield,
  Truck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildEscrowInvoiceData, formatInvoiceDateTime } from "@/lib/escrow-invoice";
import { hasAdminPermission } from "@/lib/rbac";
import { DocumentPreviewActions } from "@/app/dashboard/_components/document-preview-actions";

export const dynamic = "force-dynamic";

function labelize(value: string) {
  return value.replaceAll("_", " ");
}

function initials(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "");
  return parts.join("") || "U";
}

function readMetadataText(metadata: unknown, keys: string[]) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

export default async function EscrowInvoicePreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const { id } = await params;
  const userId = session.user.id;
  const isAdmin = hasAdminPermission(session.user.role, "ESCROW_GLOBAL_READ");

  const escrow = await db.escrow.findUnique({
    where: { id },
    include: {
      buyer: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true, email: true } },
      transactions: {
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!escrow) redirect("/dashboard/escrows");
  if (escrow.buyerId !== userId && escrow.sellerId !== userId && !isAdmin) {
    redirect("/dashboard/escrows");
  }

  const invoice = buildEscrowInvoiceData(escrow);
  const fundingTransaction =
    escrow.transactions.find((transaction) => transaction.type === "FUNDING" && transaction.status === "COMPLETED") ||
    escrow.transactions.find((transaction) => transaction.type === "FUNDING") ||
    null;

  const docId = `SD-AGR-${escrow.id.slice(0, 8).toUpperCase()}`;
  const issuedAt = formatInvoiceDateTime(escrow.createdAt);
  const generatedAt = formatInvoiceDateTime(new Date());
  const statusLabel = labelize(escrow.status);
  const isActive = !["SETTLED", "REFUNDED", "CANCELLED", "EXPIRED"].includes(escrow.status);

  const networkReference =
    fundingTransaction?.externalRef || fundingTransaction?.reference || escrow.paymentReference || "Not provided";

  const fundingCompleted =
    !!escrow.fundedAt ||
    ["FUNDED", "DELIVERED", "DISPUTED", "RESOLVED_RELEASE", "RESOLVED_REFUND", "SETTLED", "COMPLETED", "REFUNDED"].includes(
      escrow.status
    );
  const deliveryCompleted =
    !!escrow.deliveredAt || ["DELIVERED", "DISPUTED", "RESOLVED_RELEASE", "RESOLVED_REFUND", "SETTLED", "COMPLETED", "REFUNDED"].includes(escrow.status);
  const payoutCompleted =
    !!escrow.settledAt || !!escrow.completedAt || ["SETTLED", "COMPLETED", "RESOLVED_RELEASE"].includes(escrow.status);

  const fundedPercent = fundingCompleted ? 100 : 0;

  const subjectMatter = `${escrow.title} (${labelize(escrow.category)})`;
  const inspectionPeriodLabel = `${escrow.inspectionPeriod} day${escrow.inspectionPeriod === 1 ? "" : "s"} from delivery receipt`;
  const releaseProtocol = escrow.autoRelease
    ? "Buyer confirmation or auto-release after inspection window."
    : "Manual buyer confirmation required before payout release.";
  const assetLocation =
    readMetadataText(escrow.metadata, ["assetLocation", "deliveryLocation", "location", "warehouse"]) || "Not provided";

  const checksum = `0x${createHash("sha256")
    .update(`${escrow.id}:${escrow.updatedAt.toISOString()}:${networkReference}`)
    .digest("hex")
    .slice(0, 40)}`;

  const verifyUrl = `suredeal.com/verify-doc/${docId}`;

  const backHref = `/dashboard/escrows/${escrow.id}`;
  const exportTargetId = "agreement-export-root";
  const pdfFileName = `${invoice.reference.replace("#", "")}-escrow-summary.pdf`;

  return (
    <div className="min-h-screen bg-[#F2F4ED] text-[#191C18] print:bg-white">
      <header className="sticky top-0 z-20 border-b border-[#D8E4CF] bg-[#F8FAF3]/95 px-4 py-4 backdrop-blur print:hidden sm:px-8">
        <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <span className="font-headline text-2xl font-black tracking-tight">SureDeal Docs</span>
            <nav className="hidden items-center gap-6 text-sm text-[#6F7D71] md:flex">
              <span>Templates</span>
              <span>Archives</span>
              <span className="border-b-2 border-[#C8F542] pb-0.5 font-semibold text-[#191C18]">Statement View</span>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href={backHref}
              className="inline-flex items-center gap-2 rounded-full border border-[#D8E4CF] bg-white px-4 py-2 text-sm font-semibold"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
            <DocumentPreviewActions exportTargetId={exportTargetId} fileName={pdfFileName} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px]">
        <aside className="hidden w-64 shrink-0 border-r border-[#D8E4CF] bg-[#F1F6E8] px-6 py-10 print:hidden lg:block">
          <p className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Document Navigator</p>
          <p className="mt-1 font-ledger text-[10px] uppercase tracking-[0.16em] text-[#9AA697]">V2.4.0 High-Confidence</p>
          <nav className="mt-8 space-y-2 text-sm">
            {[
              "Statement View",
              "Parties",
              "Financials",
              "Line Items",
              "Compliance",
            ].map((item, index) => (
              <div
                key={item}
                className={`rounded-full px-4 py-2.5 ${index === 0 ? "bg-white font-semibold text-[#0F1B13]" : "text-[#6F7D71]"}`}
              >
                {item}
              </div>
            ))}
          </nav>
        </aside>

        <main className="flex-1 px-4 py-8 sm:px-8 sm:py-10 print:p-0">
          <article
            id={exportTargetId}
            className="paper-canvas relative mx-auto flex min-h-[1120px] w-full max-w-[842px] flex-col overflow-hidden rounded-[26px] border border-[#D8E4CF] bg-white p-8 shadow-[0_40px_60px_-15px_rgba(25,28,24,0.08)] print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:p-8 print:shadow-none sm:p-12"
          >
            <div className="pointer-events-none absolute right-[-120px] top-[-120px] h-[360px] w-[360px] rounded-full bg-gradient-to-br from-[#C8F542]/25 to-[#73FCCF]/10 blur-[70px]" />

            <header className="mb-12 flex flex-wrap items-start justify-between gap-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C8F542] text-[#3B4D00]">
                    <Shield className="h-5 w-5" />
                  </div>
                  <span className="font-headline text-4xl font-extrabold tracking-tighter">SureDeal</span>
                </div>
                <h1 className="max-w-md font-headline text-4xl font-extrabold leading-tight tracking-tight">
                  Escrow Terms &amp; Agreement
                </h1>
              </div>

              <div className="flex flex-col items-end gap-2 text-right">
                <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${isActive ? "bg-[#85FB9A] text-[#007431]" : "bg-[#E1E3DD] text-[#444935]"}`}>
                  <span className={`h-2 w-2 rounded-full ${isActive ? "bg-[#28B463]" : "bg-[#747963]"}`} />
                  {statusLabel}
                </span>
                <div className="mt-2 space-y-1 font-ledger text-xs text-[#6F7D71]">
                  <p>
                    DOC ID: <span className="font-bold text-[#191C18]">{docId}</span>
                  </p>
                  <p>
                    ISSUED: <span className="text-[#191C18]">{issuedAt}</span>
                  </p>
                </div>
              </div>
            </header>

            <section className="mb-12 grid grid-cols-12 gap-6">
              <div className="col-span-12 rounded-[22px] bg-[#F2F4ED] p-6 md:col-span-5">
                <p className="mb-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Principal Buyer</p>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E1E3DD] font-headline text-sm font-bold">
                    {initials(invoice.buyer.name)}
                  </div>
                  <div>
                    <h3 className="font-headline text-3xl font-bold leading-none">{invoice.buyer.name}</h3>
                    <p className="mt-1 text-sm text-[#6F7D71]">{invoice.buyer.email}</p>
                  </div>
                </div>
              </div>

              <div className="col-span-12 hidden items-center justify-center md:col-span-2 md:flex">
                <span className="text-3xl text-[#9AA697]">&lt;-&gt;</span>
              </div>

              <div className="col-span-12 rounded-[22px] bg-[#F2F4ED] p-6 md:col-span-5">
                <p className="mb-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Merchant Seller</p>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E1E3DD] font-headline text-sm font-bold">
                    {initials(invoice.seller.name)}
                  </div>
                  <div>
                    <h3 className="font-headline text-3xl font-bold leading-none">{invoice.seller.name}</h3>
                    <p className="mt-1 text-sm text-[#6F7D71]">{invoice.seller.email}</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="mb-12 rounded-[20px] border border-[#E1E3DD] bg-white px-6 py-7 sm:px-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Total Deal Value</p>
                  <p className="mt-2 font-ledger text-6xl font-bold tracking-tight text-[#191C18]">{invoice.principalAmount}</p>
                </div>
                <div className="rounded-lg bg-[#73FCCF]/30 px-4 py-2">
                  <div className="mb-1 h-1.5 w-32 overflow-hidden rounded-full bg-[#006C52]/20">
                    <div className="h-full rounded-full bg-[#006C52]" style={{ width: `${fundedPercent}%` }} />
                  </div>
                  <p className="font-ledger text-xs font-bold text-[#006C52]">FUNDED {fundedPercent}%</p>
                </div>
              </div>
            </section>

            <section className="mb-12">
              <h2 className="mb-5 flex items-center gap-3 font-headline text-2xl font-bold">
                <span className="h-[2px] w-8 bg-[#4F6600]" />
                Transaction Parameters
              </h2>
              <div className="space-y-3">
                <ParamRow label="Subject Matter" value={subjectMatter} tone="soft" />
                <ParamRow
                  label="Inspection Period"
                  value={inspectionPeriodLabel}
                  icon={<CalendarDays className="h-4 w-4 text-[#4F6600]" />}
                  tone="plain"
                />
                <ParamRow label="Release Protocol" value={releaseProtocol} tone="soft" />
                <ParamRow
                  label="Asset Location"
                  value={assetLocation}
                  icon={<MapPin className="h-4 w-4 text-[#4F6600]" />}
                  tone="plain"
                />
              </div>
            </section>

            <section className="mb-12 rounded-[24px] border border-[#D8E4CF] bg-[#F8FAF3] p-6 sm:p-8">
              <h2 className="mb-7 font-headline text-3xl font-bold">Agreement Milestones</h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <Milestone
                  label="Funding"
                  date={escrow.fundedAt ? formatInvoiceDateTime(escrow.fundedAt) : fundingCompleted ? "In progress" : "Pending"}
                  complete={fundingCompleted}
                  icon={<Check className="h-4 w-4" />}
                />
                <Milestone
                  label="Delivery"
                  date={escrow.deliveredAt ? formatInvoiceDateTime(escrow.deliveredAt) : deliveryCompleted ? "In transit" : "Pending"}
                  complete={deliveryCompleted}
                  icon={<Truck className="h-4 w-4" />}
                />
                <Milestone
                  label="Payout"
                  date={
                    escrow.settledAt
                      ? formatInvoiceDateTime(escrow.settledAt)
                      : escrow.completedAt
                        ? formatInvoiceDateTime(escrow.completedAt)
                        : payoutCompleted
                          ? "Queued"
                          : "Pending release"
                  }
                  complete={payoutCompleted}
                  icon={<Wallet className="h-4 w-4" />}
                />
              </div>
            </section>

            <section className="mb-12">
              <p className="mb-4 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Legal Notice &amp; Terms</p>
              <div className="space-y-3 text-sm leading-relaxed text-[#6F7D71]">
                <p>
                  This document summarizes the escrow agreement between the listed buyer and seller.
                  If any conflict exists, the platform master escrow policy and immutable event history govern final interpretation.
                </p>
                <p>
                  Funds are held under SureDeal custodial controls and only released by verified lifecycle events,
                  mutual confirmation, or dispute resolution outcomes.
                </p>
              </div>
            </section>

            <section className="mt-auto flex flex-wrap items-end justify-between gap-6 border-t border-[#D8E4CF] pt-8">
              <div className="flex flex-wrap gap-8">
                <div>
                  <p className="mb-2 font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71]">Auditor Stamp</p>
                  <div className="flex h-12 w-36 items-center justify-center rounded-lg border border-dashed border-[#C4C9AF] bg-[#F2F4ED]">
                    <span className="font-ledger text-[9px] uppercase text-[#9AA697]">SYSTEM SIGNED</span>
                  </div>
                </div>
                <div>
                  <p className="mb-2 font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71]">Checksum Hash</p>
                  <p className="max-w-[220px] truncate font-ledger text-[11px] text-[#6F7D71]">{checksum}</p>
                  <p className="mt-1 font-ledger text-[10px] text-[#006C52]">{verifyUrl}</p>
                </div>
              </div>

              <div className="text-right">
                <div className="mb-2 flex h-20 w-20 items-center justify-center rounded-md border border-[#D8E4CF] bg-[#F2F4ED]">
                  <QrCode className="h-10 w-10 text-[#6F7D71]" />
                </div>
                <p className="font-ledger text-[9px] uppercase tracking-[0.16em] text-[#6F7D71]">VERIFY AUTHENTICITY</p>
              </div>
            </section>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <p className="font-ledger text-[10px] uppercase tracking-[0.16em] text-[#6F7D71]">
                Digitally generated - no wet signature required
              </p>
              <p className="font-ledger text-[10px] uppercase tracking-[0.16em] text-[#6F7D71]">Generated: {generatedAt}</p>
            </div>
          </article>
        </main>
      </div>

      <footer className="border-t border-[#D8E4CF] bg-[#F8FAF3] px-6 py-6 print:hidden">
        <div className="mx-auto flex w-full max-w-[1360px] flex-wrap items-center justify-between gap-3">
          <p className="font-ledger text-[10px] uppercase tracking-[0.16em] text-[#6F7D71]">
            (c) {new Date().getFullYear()} SureDeal Financial. All rights reserved.
          </p>
          <div className="flex items-center gap-6 font-ledger text-[10px] uppercase tracking-[0.16em] text-[#6F7D71]">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Security Whitepaper</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function ParamRow({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: string;
  tone: "soft" | "plain";
  icon?: React.ReactNode;
}) {
  return (
    <div className={`grid grid-cols-12 items-center gap-3 rounded-xl px-5 py-4 ${tone === "soft" ? "bg-[#F2F4ED]" : "bg-white"}`}>
      <div className="col-span-12 font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71] sm:col-span-4">
        {label}
      </div>
      <div className="col-span-12 flex items-center gap-2 font-medium text-[#191C18] sm:col-span-8">
        {icon}
        <span>{value}</span>
      </div>
    </div>
  );
}

function Milestone({
  label,
  date,
  complete,
  icon,
}: {
  label: string;
  date: string;
  complete: boolean;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-full ${complete ? "bg-[#4F6600] text-white" : "bg-[#E1E3DD] text-[#747963]"}`}>
        {icon}
      </div>
      <p className="font-headline text-lg font-bold">{label}</p>
      <p className="mt-1 font-ledger text-[10px] uppercase tracking-[0.12em] text-[#6F7D71]">{date}</p>
    </div>
  );
}
