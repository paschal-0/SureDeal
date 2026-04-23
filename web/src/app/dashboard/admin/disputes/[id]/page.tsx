import Link from "next/link";
import { redirect } from "next/navigation";
import { DisputeStatus, EscrowStatus } from "@prisma/client";
import {
  Bell,
  Circle,
  Clock3,
  Download,
  FileText,
  MessageCircle,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  User,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDisputePlaybook } from "@/lib/dispute-policy";
import { getDisputeThreadState } from "@/lib/dispute-thread";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { AdminDisputeWorkbenchActions } from "./workbench-actions-client";
import { DisputeThreadClient } from "@/app/dashboard/_components/dispute-thread-client";

function formatTimelineStamp(value: Date) {
  const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
  })
    .format(value)
    .toUpperCase();
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);

  return `${date}, ${time} GMT`;
}

function getSlaCountdown(params: {
  status: DisputeStatus;
  createdAt: Date;
  firstResponseDueAt: Date | null;
  evidenceDueAt: Date | null;
  resolutionDueAt: Date | null;
}) {
  const dueAt =
    params.status === "OPEN"
      ? params.firstResponseDueAt || params.resolutionDueAt || params.createdAt
      : params.status === "EVIDENCE_REQUESTED"
        ? params.evidenceDueAt || params.resolutionDueAt || params.createdAt
        : params.resolutionDueAt || params.createdAt;
  const remainingMinutes = Math.floor((dueAt.getTime() - Date.now()) / (60 * 1000));

  if (remainingMinutes <= 0) {
    const overdueMinutes = Math.abs(remainingMinutes);
    const h = Math.floor(overdueMinutes / 60);
    const m = overdueMinutes % 60;
    return {
      label: `${h}h ${m}m OVERDUE`,
      toneClass: "text-[#BA1A1A]",
      dotClass: "bg-[#BA1A1A]",
    };
  }

  const h = Math.floor(remainingMinutes / 60);
  const m = remainingMinutes % 60;
  return {
    label: `${h}h ${m}m REMAINING`,
    toneClass: remainingMinutes <= 240 ? "text-[#BA1A1A]" : "text-[#006C52]",
    dotClass: remainingMinutes <= 240 ? "bg-[#BA1A1A]" : "bg-[#006C52]",
  };
}

function reasonLabel(reason: string) {
  return reason.replaceAll("_", " ").toLowerCase();
}

function confidenceScore(params: {
  sellerCompletedDeals: number;
  buyerKycVerified: boolean;
  sellerKycVerified: boolean;
  status: DisputeStatus;
}) {
  const base = 62;
  const sellerScore = Math.min(24, Math.floor(params.sellerCompletedDeals / 2));
  const buyerKyc = params.buyerKycVerified ? 6 : 0;
  const sellerKyc = params.sellerKycVerified ? 6 : 0;
  const riskPenalty = params.status === "ESCALATED" ? 10 : params.status === "EVIDENCE_REQUESTED" ? 4 : 0;
  return Math.max(12, Math.min(100, base + sellerScore + buyerKyc + sellerKyc - riskPenalty));
}

function auditTone(action: string) {
  if (action.includes("resolve")) return "text-[#006E2D]";
  if (action.includes("escalate")) return "text-[#BA1A1A]";
  if (action.includes("evidence")) return "text-[#00513D]";
  return "text-[#444935] dark:text-[#9EA8CC]";
}

function auditTitle(action: string) {
  if (action === "admin.dispute.assignment.update") return "Ownership updated";
  if (action === "admin.dispute.status.update") return "Status updated";
  if (action === "admin.dispute.resolve") return "Final resolution recorded";
  return action.replaceAll(".", " ");
}

export default async function AdminDisputeDetailWorkbenchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const { id } = await params;

  const dispute = await db.dispute.findUnique({
    where: { id },
    include: {
      openedBy: { select: { id: true, name: true, email: true } },
      assignedAdmin: { select: { id: true, name: true, email: true } },
      escrow: {
        include: {
          buyer: { select: { id: true, name: true, email: true, kycStatus: true } },
          seller: { select: { id: true, name: true, email: true, kycStatus: true } },
          stageEvidence: {
            include: { uploadedBy: { select: { id: true, name: true, email: true } } },
            orderBy: { createdAt: "asc" },
            take: 80,
          },
        },
      },
      evidence: {
        include: {
          uploadedBy: { select: { id: true, name: true, email: true } },
          visionAnalysis: true,
        },
        orderBy: { createdAt: "asc" },
      },
      visionSummary: true,
      messages: {
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 180,
      },
      events: {
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 260,
      },
    },
  });

  if (!dispute) redirect("/dashboard/admin/disputes");

  const threadState = await getDisputeThreadState({
    disputeId: dispute.id,
    viewerId: session.user.id,
    viewerRole: session.user.role,
  });

  const [sellerCompletedDeals, auditLogs] = await Promise.all([
    db.escrow.count({
      where: {
        sellerId: dispute.escrow.sellerId,
        status: {
          in: [EscrowStatus.COMPLETED, EscrowStatus.SETTLED, EscrowStatus.RESOLVED_RELEASE],
        },
      },
    }),
    db.adminAuditLog.findMany({
      where: {
        targetType: "dispute",
        targetId: dispute.id,
      },
      include: {
        actor: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 40,
    }),
  ]);

  const countdown = getSlaCountdown({
    status: dispute.status,
    createdAt: dispute.createdAt,
    firstResponseDueAt: dispute.firstResponseDueAt,
    evidenceDueAt: dispute.evidenceDueAt,
    resolutionDueAt: dispute.resolutionDueAt,
  });
  const playbook = getDisputePlaybook(dispute.reason);
  const checklist =
    dispute.evidenceChecklist &&
    typeof dispute.evidenceChecklist === "object" &&
    !Array.isArray(dispute.evidenceChecklist)
      ? (dispute.evidenceChecklist as { required?: string[] })
      : null;
  const score = confidenceScore({
    sellerCompletedDeals,
    buyerKycVerified: dispute.escrow.buyer.kycStatus === "VERIFIED",
    sellerKycVerified: dispute.escrow.seller.kycStatus === "VERIFIED",
    status: dispute.status,
  });

  const identityVerified =
    dispute.escrow.buyer.kycStatus === "VERIFIED" && dispute.escrow.seller.kycStatus === "VERIFIED";
  const fundsSecured = [
    "FUNDED",
    "DELIVERED",
    "DISPUTED",
    "COMPLETED",
    "RESOLVED_RELEASE",
    "RESOLVED_REFUND",
    "SETTLED",
    "REFUNDED",
  ].includes(dispute.escrow.status);
  const shipmentConfirmed = ["DELIVERED", "COMPLETED", "SETTLED", "RESOLVED_RELEASE"].includes(
    dispute.escrow.status
  );

  const openStatusForActions: "OPEN" | "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED" =
    dispute.status === "OPEN" ||
    dispute.status === "UNDER_REVIEW" ||
    dispute.status === "EVIDENCE_REQUESTED" ||
    dispute.status === "ESCALATED"
      ? dispute.status
      : "UNDER_REVIEW";

  return (
    <RoleScopedAdminShell
      role={session.user.role}
      title="Dispute Workbench"
      subtitle="Full case review workspace across timeline, evidence, CV analysis, and adjudication controls."
      activeHref="/dashboard/admin/disputes"
    >
      <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <nav className="sticky top-0 z-50 flex w-full items-center justify-between bg-[#F2F4ED] dark:bg-[#0B1227]/90 px-6 py-3 backdrop-blur-2xl">
        <div className="flex items-center gap-8">
          <span className="font-headline text-4xl font-bold tracking-tight md:text-2xl">SureDeal</span>
          <div className="hidden items-center gap-6 md:flex">
            <Link
              href="/dashboard/admin/operations"
              className="rounded-full px-3 py-1 font-medium text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
            >
              Overview
            </Link>
            <Link href="/dashboard/admin/disputes" className="rounded-full px-3 py-1 font-bold text-[#006C52]">
              Disputes
            </Link>
            <Link
              href="/dashboard/admin/audit"
              className="rounded-full px-3 py-1 font-medium text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
            >
              Compliance
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-2 rounded-full border border-[#747963]/30 bg-white dark:bg-[#111A42] px-4 py-2 md:flex">
            <Search className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
            <input
              className="w-48 border-none bg-transparent text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
              placeholder="Search case ID..."
              type="text"
            />
          </div>
          <button className="rounded-full p-2 transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5" />
          </button>
          <button className="rounded-full p-2 transition-colors hover:bg-[#C8F542]/10">
            <Settings className="h-5 w-5" />
          </button>
          <Link
            href="/dashboard/settings"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#C8F542] text-xs font-bold"
          >
            {(session.user.name?.[0] || "A").toUpperCase()}
          </Link>
        </div>
      </nav>

      <main className="flex min-h-[calc(100vh-64px)] overflow-hidden">
        <aside className="hidden w-80 flex-col gap-8 overflow-y-auto bg-[#F2F4ED] dark:bg-[#0B1227] p-8 lg:flex">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Case Identity</span>
            <h1 className="mt-2 font-headline text-5xl font-bold tracking-tight md:text-3xl">#SD-{dispute.id.slice(0, 6).toUpperCase()}</h1>
            <div className="mt-4 flex items-center gap-2">
              <div className={`h-2 w-2 rounded-full ${countdown.dotClass}`} />
              <span className={`font-mono text-sm font-bold ${countdown.toneClass}`}>{countdown.label}</span>
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Escrow Summary</span>
              <div className="mt-3 rounded-3xl bg-white dark:bg-[#111A42] p-4">
                <span className="font-mono text-5xl font-bold text-[#007431] md:text-3xl">
                  {formatCurrency(dispute.escrow.amount, dispute.escrow.currency).replace(/^[^\d-+]+/, "₦")}
                </span>
                <p className="mt-1 text-sm text-[#747963] dark:text-[#8B97B5]">Secured in Vault {dispute.escrow.id.slice(0, 4).toUpperCase()}</p>
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Involved Parties</span>
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#73FCCF]/25 text-[#006C52]">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase text-[#747963] dark:text-[#8B97B5]">Buyer</span>
                    <p className="text-3xl font-bold tracking-tight md:text-xl">
                      {dispute.escrow.buyer.name || dispute.escrow.buyer.email}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#85FB9A]/25 text-[#006E2D]">
                    <Store className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold uppercase text-[#747963] dark:text-[#8B97B5]">Seller</span>
                    <p className="text-3xl font-bold tracking-tight md:text-xl">
                      {dispute.escrow.seller.name || dispute.escrow.seller.email}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-auto rounded-3xl bg-gradient-to-br from-[#C8F542] to-[#73FCCF] p-5">
            <span className="text-[10px] font-bold uppercase text-[#566E00]">Confidence Score</span>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="font-headline text-5xl font-extrabold text-[#3B4D00] md:text-3xl">{score}</span>
              <span className="text-sm font-bold text-[#566E00]">/100</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#3B4D00]/80">
              High merchant reliability detected based on {sellerCompletedDeals} successful completed deals.
            </p>
          </div>
        </aside>

        <section className="flex-1 overflow-y-auto bg-[#F8FAF3] dark:bg-[#050813] p-6 md:p-10">
          <header className="mb-12 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="font-headline text-6xl font-extrabold tracking-tight md:text-5xl">Evidence Timeline</h2>
              <p className="mt-2 max-w-xl text-[#747963] dark:text-[#8B97B5]">
                Chronological log of transaction events and user-submitted documentation.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC]">
                Filter All
              </button>
              <Link
                href={`/dashboard/disputes/${dispute.id}/report`}
                className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC]"
              >
                Resolution Report
              </Link>
              <Link
                href={`/api/disputes/${dispute.id}/evidence/export?format=pdf`}
                className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC]"
              >
                Export PDF
              </Link>
            </div>
          </header>

          <div className="mb-8 grid gap-4 md:grid-cols-4">
            <div className="rounded-2xl bg-white dark:bg-[#111A42] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Risk Rating
              </p>
              <p className="mt-1 text-2xl font-bold text-[#BA1A1A]">
                {dispute.riskLevel} ({dispute.riskScore}/100)
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#111A42] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Playbook
              </p>
              <p className="mt-1 text-sm font-semibold">{playbook.title}</p>
              <p className="mt-1 text-xs text-[#747963] dark:text-[#8B97B5]">{playbook.key}</p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#111A42] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Evidence Score
              </p>
              <p className="mt-1 text-2xl font-bold text-[#006C52]">{dispute.evidenceScore}%</p>
              <p className="mt-1 text-xs text-[#747963] dark:text-[#8B97B5]">
                Required: {checklist?.required?.join(", ") || "N/A"}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#111A42] p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Vision Plausibility
              </p>
              <p className="mt-1 text-2xl font-bold text-[#4F6600]">
                {typeof dispute.visionSummary?.plausibilityScore === "number"
                  ? `${dispute.visionSummary.plausibilityScore}%`
                  : "--"}
              </p>
              <p className="mt-1 text-xs text-[#747963] dark:text-[#8B97B5]">
                {(dispute.visionSummary?.status || "PENDING").replaceAll("_", " ")} •{" "}
                {(dispute.visionSummary?.severity || "N/A").replaceAll("_", " ")}
              </p>
            </div>
          </div>

          <div className="relative space-y-12">
            <div className="absolute bottom-4 left-[21px] top-4 w-px bg-[#C4C9AF]/35" />

            <div className="relative pl-14">
              <div className="absolute left-0 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#111A42] outline outline-4 outline-[#F8FAF3]">
                <ReceiptText className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </div>
              <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6 shadow-[0_40px_60px_-20px_rgba(25,28,24,0.04)]">
                <div className="mb-4 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007431]">Case Opened</span>
                  <span className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]">{formatTimelineStamp(dispute.createdAt)}</span>
                </div>
                <h4 className="text-3xl font-bold md:text-2xl">Dispute Filed: &quot;{reasonLabel(dispute.reason)}&quot;</h4>
                <p className="mt-3 text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]">{dispute.description}</p>
              </div>
            </div>

            <div className="relative pl-14">
              <div className="absolute left-0 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#111A42] outline outline-4 outline-[#F8FAF3]">
                <FileText className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </div>
              {dispute.evidence.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#C4C9AF] dark:border-[#2A3550] bg-white dark:bg-[#111A42] p-6 text-sm text-[#747963] dark:text-[#8B97B5]">
                  No evidence uploaded yet.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {dispute.evidence.map((evidence) => {
                    const findings =
                      evidence.visionAnalysis?.findings &&
                      typeof evidence.visionAnalysis.findings === "object" &&
                      !Array.isArray(evidence.visionAnalysis.findings)
                        ? (evidence.visionAnalysis.findings as Record<string, unknown>)
                        : null;
                    const comparison =
                      findings &&
                      typeof findings.comparison === "object" &&
                      findings.comparison &&
                      !Array.isArray(findings.comparison)
                        ? (findings.comparison as Record<string, unknown>)
                        : null;
                    const sideBySide =
                      comparison?.sideBySideDiffs && Array.isArray(comparison.sideBySideDiffs)
                        ? (comparison.sideBySideDiffs as Array<Record<string, unknown>>)
                        : [];
                    const topDiff =
                      sideBySide.length > 0 &&
                      typeof sideBySide[0].differenceScore === "number"
                        ? Number(sideBySide[0].differenceScore)
                        : null;

                    return (
                      <a
                        key={evidence.id}
                        href={`/api/disputes/${dispute.id}/evidence/${evidence.id}/download`}
                        className="flex items-center gap-4 rounded-3xl bg-white dark:bg-[#111A42] p-4 shadow-[0_40px_60px_-20px_rgba(25,28,24,0.04)] transition-transform hover:-translate-y-0.5"
                      >
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] text-[#006C52]">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{evidence.fileName}</p>
                          <p className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {evidence.fileType.toUpperCase()} / {formatTimelineStamp(evidence.createdAt)}
                          </p>
                          {evidence.visionAnalysis ? (
                            <>
                              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#4F6600]">
                                CV {evidence.visionAnalysis.status} / Dmg{" "}
                                {evidence.visionAnalysis.damageScore ?? 0} / Tamper{" "}
                                {evidence.visionAnalysis.tamperScore ?? 0}
                              </p>
                              {topDiff !== null ? (
                                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#93000A]">
                                  Side-by-side diff {topDiff}%
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#747963] dark:text-[#8B97B5]">
                              CV pending
                            </p>
                          )}
                        </div>
                        <Download className="ml-auto h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="relative pl-14">
              <div className="absolute left-0 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#111A42] outline outline-4 outline-[#F8FAF3]">
                <Truck className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </div>
              {dispute.escrow.stageEvidence.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#C4C9AF] dark:border-[#2A3550] bg-white dark:bg-[#111A42] p-6 text-sm text-[#747963] dark:text-[#8B97B5]">
                  No pre-dispute stage evidence uploaded on this escrow.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {dispute.escrow.stageEvidence.map((evidence) => (
                    <a
                      key={evidence.id}
                      href={`/api/escrows/${dispute.escrow.id}/evidence/${evidence.id}/download`}
                      className="flex items-center gap-4 rounded-3xl bg-white dark:bg-[#111A42] p-4 shadow-[0_40px_60px_-20px_rgba(25,28,24,0.04)] transition-transform hover:-translate-y-0.5"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] text-[#006C52]">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{evidence.fileName}</p>
                        <p className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                          {evidence.captureStage.replaceAll("_", " ")} / {formatTimelineStamp(evidence.createdAt)}
                        </p>
                      </div>
                      <Download className="ml-auto h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="relative pl-14">
              <div className="absolute left-0 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#111A42] outline outline-4 outline-[#F8FAF3]">
                <MessageCircle className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </div>
              <div className="rounded-3xl border-l-4 border-[#4F6600] bg-white dark:bg-[#111A42] p-6 shadow-[0_40px_60px_-20px_rgba(25,28,24,0.04)]">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#191C18] dark:text-[#EFF2EB]">
                      {dispute.openedBy.name || dispute.openedBy.email}
                    </span>
                    <span className="rounded-full bg-[#C8F542] px-2 py-0.5 text-[10px] font-bold uppercase text-[#566E00]">
                      {dispute.openedById === dispute.escrow.sellerId ? "Seller" : "Buyer"}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]">{formatTimelineStamp(dispute.createdAt)}</span>
                </div>
                <p className="text-sm italic leading-relaxed text-[#444935] dark:text-[#9EA8CC]">&quot;{dispute.description}&quot;</p>
              </div>
            </div>

            {auditLogs.map((log) => (
              <div key={log.id} className="relative pl-14">
                <div className="absolute left-0 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#111A42] outline outline-4 outline-[#F8FAF3]">
                  <Clock3 className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                </div>
                <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6 shadow-[0_40px_60px_-20px_rgba(25,28,24,0.04)]">
                  <div className="mb-2 flex items-center justify-between">
                    <span className={`text-xs font-bold uppercase tracking-[0.2em] ${auditTone(log.action)}`}>
                      {auditTitle(log.action)}
                    </span>
                    <span className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]">{formatTimelineStamp(log.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">
                    Actor: {log.actor?.name || log.actor?.email || "System"}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {threadState ? (
            <div className="mt-10">
              <DisputeThreadClient
                disputeId={dispute.id}
                currentUserId={session.user.id}
                viewerIsAdmin
                initialThread={threadState}
              />
            </div>
          ) : null}
        </section>

        <aside className="hidden w-96 flex-col gap-8 overflow-y-auto bg-white dark:bg-[#111A42] p-8 shadow-[-20px_0_40px_rgba(0,0,0,0.02)] xl:flex">
          <div>
            <h3 className="font-headline text-3xl font-bold tracking-tight md:text-xl">Workbench Actions</h3>
            <p className="mt-1 text-sm text-[#747963] dark:text-[#8B97B5]">Review the evidence before final verdict.</p>
          </div>

          <AdminDisputeWorkbenchActions
            disputeId={dispute.id}
            currentAdminId={session.user.id}
            assignedAdminId={dispute.assignedAdminId}
            currentStatus={openStatusForActions}
          />

          <div className="mt-auto rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] p-5">
            <div className="mb-4 flex items-center gap-3">
              <div className="h-2 w-2 rounded-full bg-[#4F6600]" />
              <span className="text-xs font-bold uppercase tracking-[0.2em]">Protocol Check</span>
            </div>

            <ul className="space-y-3">
              <li className="flex items-start gap-2 text-xs leading-tight text-[#444935] dark:text-[#9EA8CC]">
                {identityVerified ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 text-[#007431]" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                )}
                Identity verified for both parties.
              </li>
              <li className="flex items-start gap-2 text-xs leading-tight text-[#444935] dark:text-[#9EA8CC]">
                {fundsSecured ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 text-[#007431]" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                )}
                Funds secured in Escrow Vault.
              </li>
              <li className="flex items-start gap-2 text-xs leading-tight text-[#444935] dark:text-[#9EA8CC]">
                {shipmentConfirmed ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 text-[#007431]" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                )}
                Shipment tracking final delivery confirmed.
              </li>
            </ul>
          </div>
        </aside>
      </main>
      </div>
    </RoleScopedAdminShell>
  );
}



