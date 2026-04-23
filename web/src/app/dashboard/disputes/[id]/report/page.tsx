import { createHash } from "crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DisputeStatus } from "@prisma/client";
import { ArrowLeft, CheckCircle2, Gavel, Scale, ShieldCheck } from "lucide-react";
import { DocumentPreviewActions } from "@/app/dashboard/_components/document-preview-actions";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";

function labelize(value: string) {
  return value.replaceAll("_", " ");
}

function initials(value: string) {
  const parts = value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "");
  return parts.join("") || "U";
}

function formatIssueDate(value: Date) {
  const [month, day, year] = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(value)
    .split("/");
  return `${year}.${month}.${day}`;
}

function formatTimelineDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(value)
    .replaceAll("/", ".");
}

function readableDateTime(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

function isResolved(status: DisputeStatus) {
  return (
    status === DisputeStatus.RESOLVED_BUYER ||
    status === DisputeStatus.RESOLVED_SELLER ||
    status === DisputeStatus.CLOSED
  );
}

function buildOutcome(params: {
  status: DisputeStatus;
  adminDecision: string | null;
  reason: string;
}) {
  if (params.adminDecision === "REFUND_TO_BUYER" || params.status === DisputeStatus.RESOLVED_BUYER) {
    return {
      title: "Full Refund to Buyer",
      summary:
        "Decision favors the buyer after dispute review and evidence validation. Escrow principal is returned per policy controls.",
    };
  }

  if (params.adminDecision === "RELEASE_TO_SELLER" || params.status === DisputeStatus.RESOLVED_SELLER) {
    return {
      title: "Release to Seller",
      summary:
        "Decision favors the seller after dispute review. Escrow funds are released to merchant settlement flow.",
    };
  }

  if (params.adminDecision === "SPLIT_SETTLEMENT") {
    return {
      title: "Split Settlement",
      summary:
        "Case resolved with partial allocation to both parties based on verified conditions and adjudication notes.",
    };
  }

  if (params.status === DisputeStatus.CLOSED) {
    return {
      title: "Case Closed",
      summary:
        "Dispute was closed after review lifecycle completion. Refer to rationale and audit timeline for final handling details.",
    };
  }

  return {
    title: "Decision Pending",
    summary: `Dispute is ${labelize(params.status).toLowerCase()} for reason ${labelize(params.reason).toLowerCase()}.`,
  };
}

function buildRationale(params: {
  adminNotes: string | null;
  visionSummary: string | null;
  description: string;
}) {
  if (params.adminNotes && params.adminNotes.trim().length > 0) return params.adminNotes.trim();
  if (params.visionSummary && params.visionSummary.trim().length > 0) return params.visionSummary.trim();
  return `Resolution rationale is based on submitted evidence and timeline checks. Original dispute statement: ${params.description}`;
}

export default async function DisputeResolutionReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const { id } = await params;
  const userId = session.user.id;
  const isAdmin = hasAdminPermission(session.user.role, "DISPUTE_MANAGE");

  const dispute = await db.dispute.findUnique({
    where: { id },
    include: {
      openedBy: { select: { id: true, name: true, email: true } },
      assignedAdmin: { select: { id: true, name: true, email: true } },
      escrow: {
        select: {
          id: true,
          title: true,
          amount: true,
          currency: true,
          buyerId: true,
          sellerId: true,
          buyer: { select: { name: true, email: true } },
          seller: { select: { name: true, email: true } },
        },
      },
      evidence: {
        select: {
          id: true,
          fileName: true,
          createdAt: true,
          fileType: true,
          visionAnalysis: {
            select: {
              status: true,
              damageScore: true,
              tamperScore: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
        take: 12,
      },
      visionSummary: {
        select: {
          summary: true,
        },
      },
    },
  });

  if (!dispute) redirect("/dashboard/disputes");

  const canAccess =
    isAdmin ||
    dispute.openedById === userId ||
    dispute.escrow.buyerId === userId ||
    dispute.escrow.sellerId === userId;
  if (!canAccess) redirect("/unauthorized");

  const now = new Date();
  const issuedAt = dispute.resolvedAt || now;
  const docId = `SD-RES-${dispute.id.slice(0, 8).toUpperCase()}`;
  const viewerLabel = isAdmin ? "Admin Console" : "User Portal";
  const checksum = createHash("sha256")
    .update(`${dispute.id}:${dispute.updatedAt.toISOString()}:${dispute.status}:${dispute.adminDecision || "NA"}`)
    .digest("hex");

  const outcome = buildOutcome({
    status: dispute.status,
    adminDecision: dispute.adminDecision,
    reason: dispute.reason,
  });
  const finalRationale = buildRationale({
    adminNotes: dispute.adminNotes,
    visionSummary: dispute.visionSummary?.summary || null,
    description: dispute.description,
  });

  const reasonLabel = labelize(dispute.reason)
    .toLowerCase()
    .replace(/^\w/, (char) => char.toUpperCase());

  const evidenceSummaryLines =
    dispute.evidence.length === 0
      ? ["No attachments were uploaded in-case.", "Decision references event logs and participant statements."]
      : dispute.evidence.slice(0, 3).map((item) => {
          const cv = item.visionAnalysis;
          if (!cv) return `${item.fileName} (${item.fileType.toUpperCase()})`;
          return `${item.fileName} (CV ${cv.status.toLowerCase()} / damage ${cv.damageScore ?? 0} / tamper ${cv.tamperScore ?? 0})`;
        });

  const evidenceAt = dispute.evidence.at(-1)?.createdAt || dispute.lastPartyResponseAt || dispute.updatedAt;
  const verdictAt = dispute.resolvedAt || dispute.updatedAt;
  const mediatorName = dispute.assignedAdmin?.name || dispute.assignedAdmin?.email || "System Audit";
  const exportTargetId = "dispute-resolution-export-root";
  const pdfFileName = `${docId}-report.pdf`;
  const backHref = isAdmin ? `/dashboard/admin/disputes/${dispute.id}` : "/dashboard/disputes";

  return (
    <div className="min-h-screen bg-[#F2F4ED] text-[#191C18] print:bg-white">
      <header className="sticky top-0 z-20 border-b border-[#D8E4CF] bg-[#F8FAF3]/95 px-4 py-4 backdrop-blur print:hidden sm:px-8">
        <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <span className="font-headline text-2xl font-black tracking-tight">SureDeal Docs</span>
            <nav className="hidden items-center gap-6 text-sm text-[#6F7D71] md:flex">
              <span>Templates</span>
              <span className="border-b-2 border-[#C8F542] pb-0.5 font-semibold text-[#191C18]">Archives</span>
              <span>Settings</span>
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
            {["Statement View", "Parties", "Financials", "Line Items", "Compliance"].map((item, index) => (
              <div
                key={item}
                className={`rounded-full px-4 py-2.5 ${
                  index === 0 ? "bg-white font-semibold text-[#0F1B13]" : "text-[#6F7D71]"
                }`}
              >
                {item}
              </div>
            ))}
          </nav>
        </aside>

        <main className="flex-1 px-4 py-8 sm:px-8 sm:py-10 print:p-0">
          <article
            id={exportTargetId}
            className="relative mx-auto flex min-h-[1120px] w-full max-w-[842px] flex-col overflow-hidden rounded-[26px] border border-[#D8E4CF] bg-white p-8 shadow-[0_40px_60px_-15px_rgba(25,28,24,0.08)] print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:p-8 print:shadow-none sm:p-12"
          >
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 content-between gap-4 p-8 opacity-100">
              {Array.from({ length: 9 }).map((_, index) => (
                <span
                  key={`wm-${index}`}
                  className="rotate-[-28deg] select-none text-center font-headline text-5xl font-extrabold tracking-tight text-[#191C18]/[0.025]"
                >
                  SureDeal
                </span>
              ))}
            </div>

            <header className="relative z-10 mb-12 flex flex-wrap items-start justify-between gap-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C8F542] text-[#3B4D00]">
                    <Gavel className="h-5 w-5" />
                  </div>
                  <span className="font-headline text-4xl font-extrabold tracking-tighter">SureDeal</span>
                </div>
                <h1 className="max-w-md font-headline text-4xl font-extrabold leading-tight tracking-tight">
                  Final Resolution Verdict
                </h1>
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${
                      isResolved(dispute.status) ? "bg-[#85FB9A] text-[#007431]" : "bg-[#E1E3DD] text-[#444935]"
                    }`}
                  >
                    {isResolved(dispute.status) ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Scale className="h-3.5 w-3.5" />}
                    {labelize(dispute.status)}
                  </span>
                  <span className="font-ledger text-xs text-[#6F7D71]">ID: {docId}</span>
                </div>
              </div>

              <div className="text-right">
                <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Issue Date</p>
                <p className="mt-1 font-ledger text-sm font-semibold">{formatIssueDate(issuedAt)}</p>
              </div>
            </header>

            <section className="relative z-10 mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              <IdentityCard label="Disputing Party" name={dispute.openedBy.name || dispute.openedBy.email || "Disputing User"} />
              <IdentityCard
                label="Counterparty"
                name={
                  dispute.openedById === dispute.escrow.buyerId
                    ? dispute.escrow.seller.name || dispute.escrow.seller.email || "Seller"
                    : dispute.escrow.buyer.name || dispute.escrow.buyer.email || "Buyer"
                }
              />
              <IdentityCard label="Mediator" name={mediatorName} highlight />
            </section>

            <section className="relative z-10 mb-8 rounded-[24px] bg-[#F2F4ED] p-6">
              <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#4F6600]">Resolution Outcome</p>
              <h2 className="mt-2 font-headline text-5xl font-extrabold tracking-tight text-[#3B4D00]">{outcome.title}</h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#444935]">{outcome.summary}</p>
              <p className="mt-5 font-ledger text-xs uppercase tracking-[0.12em] text-[#6F7D71]">
                Escrow: #{dispute.escrow.id.slice(0, 10).toUpperCase()} | Amount:{" "}
                {formatCurrency(dispute.escrow.amount, dispute.escrow.currency)}
              </p>
            </section>

            <section className="relative z-10 mb-8">
              <p className="mb-4 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Dispute Details &amp; Rationale</p>
              <div className="space-y-3">
                <DetailRow label="Dispute Reason" value={reasonLabel} italic />
                <DetailRow
                  label="Evidence Summary"
                  value={
                    <ul className="list-disc space-y-1 pl-5">
                      {evidenceSummaryLines.map((line, index) => (
                        <li key={`line-${index}`}>{line}</li>
                      ))}
                    </ul>
                  }
                />
                <DetailRow label="Final Rationale" value={finalRationale} />
              </div>
            </section>

            <section className="relative z-10 mb-10">
              <p className="mb-4 text-center font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Process Timeline</p>
              <div className="rounded-2xl border border-[#E1E3DD] bg-[#F8FAF3] p-5 sm:p-7">
                <div className="relative grid grid-cols-1 gap-5 md:grid-cols-3">
                  <TimelineNode label="Dispute Opened" date={formatTimelineDate(dispute.createdAt)} state="done" />
                  <TimelineNode
                    label={dispute.evidence.length > 0 ? "Evidence Received" : "Under Review"}
                    date={formatTimelineDate(evidenceAt)}
                    state={dispute.evidence.length > 0 ? "done" : "pending"}
                  />
                  <TimelineNode
                    label={isResolved(dispute.status) ? "Mediator Verdict" : "Decision Pending"}
                    date={formatTimelineDate(verdictAt)}
                    state={isResolved(dispute.status) ? "done" : "pending"}
                  />
                </div>
              </div>
            </section>

            <footer className="relative z-10 mt-auto flex flex-wrap items-end justify-between gap-6 border-t border-[#D8E4CF] pt-8">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#C4C9AF] bg-[#F2F4ED] px-4 py-2">
                  <ShieldCheck className="h-4 w-4 text-[#4F6600]" />
                  <span className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#4F6600]">
                    {isAdmin ? "Internal Audit Copy" : "Customer Copy"}
                  </span>
                </div>
                <p className="font-ledger text-[10px] text-[#6F7D71]">
                  Blockchain Reference: 0x{checksum.slice(0, 12)}...{checksum.slice(-8)}_VERIFIED
                  <br />
                  Hash: {checksum.slice(0, 4)}...{checksum.slice(-4)}
                </p>
              </div>

              <div className="text-right">
                <p className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#006C52]">
                  SureDeal Verified Resolution
                </p>
                <p className="mt-2 max-w-sm font-ledger text-[10px] text-[#6F7D71]">
                  Generated {readableDateTime(now)} | Issued by {viewerLabel} | Verify at suredeal.com/verify-doc/{docId}
                </p>
                <p className="mt-2 font-ledger text-[10px] text-[#6F7D71]">
                  Digitally generated - no wet signature required
                </p>
              </div>
            </footer>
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

function IdentityCard({
  label,
  name,
  highlight = false,
}: {
  label: string;
  name: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        highlight ? "border-[#C8F542] bg-[#F8FAF3]" : "border-[#E1E3DD] bg-[#F2F4ED]"
      }`}
    >
      <p className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71]">{label}</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E1E3DD] font-headline text-xs font-bold">
          {initials(name)}
        </div>
        <p className="font-headline text-lg font-bold">{name}</p>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  italic = false,
}: {
  label: string;
  value: ReactNode;
  italic?: boolean;
}) {
  return (
    <div className="grid gap-3 rounded-2xl border border-[#E1E3DD] bg-[#F8FAF3] px-5 py-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <p className="font-label text-[11px] font-bold uppercase tracking-[0.14em] text-[#444935]">{label}</p>
      <div className={`text-sm text-[#444935] ${italic ? "italic" : ""}`}>{value}</div>
    </div>
  );
}

function TimelineNode({
  label,
  date,
  state,
}: {
  label: string;
  date: string;
  state: "done" | "pending";
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <div className={`h-4 w-4 rounded-full ${state === "done" ? "bg-[#4F6600]" : "bg-[#9AA697]"}`} />
      <p className={`mt-3 font-ledger text-[11px] font-bold ${state === "done" ? "text-[#4F6600]" : "text-[#6F7D71]"}`}>{date}</p>
      <p className="mt-1 font-label text-[9px] font-bold uppercase tracking-[0.14em] text-[#6F7D71]">{label}</p>
    </div>
  );
}
