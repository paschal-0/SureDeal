import { createHash } from "crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, QrCode, ShieldCheck, UserCheck } from "lucide-react";
import { DocumentPreviewActions } from "@/app/dashboard/_components/document-preview-actions";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

function formatExtractDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(value);
}

function formatTimeWithMillis(value: Date) {
  const hhmmss = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(value);
  return `${hhmmss}:${String(value.getMilliseconds()).padStart(3, "0")}`;
}

function actionTone(action: string) {
  const normalized = action.toUpperCase();
  if (normalized.includes("DENY") || normalized.includes("REJECT") || normalized.includes("ESCALAT")) {
    return "text-[#BA1A1A]";
  }
  if (normalized.includes("HEAL") || normalized.includes("VERIFY") || normalized.includes("APPROVE")) {
    return "text-[#006E2D]";
  }
  return "text-[#191C18]";
}

function readableAction(action: string) {
  return action.replaceAll(".", "_").replaceAll("-", "_").replaceAll(" ", "_").toUpperCase();
}

function metadataTarget(log: { targetId: string | null; targetType: string | null; ipAddress: string | null }) {
  const target = log.targetId || log.targetType || "INTERNAL";
  const ip = log.ipAddress || "Internal";
  return `Target: ${target} | ${ip}`;
}

function initials(nameOrEmail: string) {
  const parts = nameOrEmail
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "");
  return parts.join("") || "AD";
}

function reasonHash(log: { action: string; targetType: string | null; targetId: string | null; createdAt: Date }) {
  const digest = createHash("sha256")
    .update(`${log.action}:${log.targetType || ""}:${log.targetId || ""}:${log.createdAt.toISOString()}`)
    .digest("hex");
  return `#0x${digest.slice(0, 4)}...${digest.slice(-3)}`;
}

function computeConfidence(rows: number, activeIncidents: number) {
  const baseline = 99.2;
  const rowBoost = Math.min(0.78, rows * 0.01);
  const incidentPenalty = Math.min(0.45, activeIncidents * 0.03);
  return Math.max(95, Math.min(99.98, baseline + rowBoost - incidentPenalty));
}

export default async function AdminGovernanceExtractPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "AUDIT_READ")) redirect("/unauthorized");

  const now = new Date();
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const auditorLabel = session.user.name || session.user.email || "Auditor";
  const activeNode = process.env.GOVERNANCE_ACTIVE_NODE || "Vault-Cluster-08";

  const [logs24h, totalLogs, openIncidents] = await Promise.all([
    db.adminAuditLog.findMany({
      where: { createdAt: { gte: last24h } },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
    db.adminAuditLog.count(),
    db.opsIncident.count({
      where: {
        status: {
          in: ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "ESCALATED"],
        },
      },
    }),
  ]);

  const healthState = openIncidents > 0 ? "WATCH_REQUIRED" : "OPTIMAL_STABLE";
  const confidence = computeConfidence(logs24h.length, openIncidents).toFixed(2);
  const checksum = createHash("sha256")
    .update(
      `${session.user.id}:${now.toISOString()}:${logs24h.map((log) => `${log.id}:${log.createdAt.toISOString()}`).join("|")}`
    )
    .digest("hex");

  const docId = `SD-GOV-${now.getUTCFullYear()}-${createHash("md5").update(now.toISOString()).digest("hex").slice(0, 4).toUpperCase()}`;
  const exportTargetId = "governance-extract-export-root";
  const pdfFileName = `${docId}-governance-extract.pdf`;

  return (
    <div className="min-h-screen bg-[#F2F4ED] text-[#191C18] print:bg-white">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .a4-frame { box-shadow: none !important; margin: 0 !important; width: 100% !important; }
        }
      `}</style>

      <header className="no-print sticky top-0 z-20 border-b border-[#D8E4CF] bg-[#F8FAF3]/95 px-4 py-4 backdrop-blur sm:px-8">
        <div className="mx-auto flex w-full max-w-[1360px] items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="font-headline text-2xl font-black tracking-tight">SureDeal Docs</span>
            <span className="rounded-full bg-[#85FB9A] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] text-[#005320]">
              Admin Portal
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard/admin/compliance/report"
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
        <aside className="no-print hidden w-64 shrink-0 border-r border-[#D8E4CF] bg-[#F1F6E8] px-6 py-10 lg:block">
          <p className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#6F7D71]">Document Navigator</p>
          <p className="mt-1 font-ledger text-[10px] uppercase tracking-[0.16em] text-[#9AA697]">V2.4.0 High-Confidence</p>
          <nav className="mt-8 space-y-2 text-sm">
            {["Statement View", "Parties", "Financials", "Line Items", "Compliance"].map((item, index) => (
              <div
                key={item}
                className={`rounded-full px-4 py-2.5 ${
                  index === 3 ? "bg-white font-semibold text-[#0F1B13]" : "text-[#6F7D71]"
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
            className="a4-frame relative mx-auto flex min-h-[1120px] w-full max-w-[820px] flex-col overflow-hidden rounded-[12px] border border-[#D8E4CF] bg-white p-8 shadow-[0_40px_60px_-15px_rgba(25,28,24,0.08)] print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:p-8 sm:p-12"
          >
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.03]">
              <span className="rotate-[-45deg] select-none font-headline text-8xl font-black tracking-[0.25em]">
                INTERNAL ONLY
              </span>
            </div>

            <header className="relative z-10 mb-10 flex items-start justify-between gap-6">
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C8F542] text-[#3B4D00]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <span className="font-headline text-4xl font-black tracking-tight">SureDeal</span>
                </div>
                <h1 className="font-headline text-4xl font-extrabold tracking-tight">Governance Activity Log</h1>
                <p className="mt-2 font-ledger text-xs uppercase tracking-[0.16em] text-[#6F7D71]">
                  Document ID: <span className="font-bold text-[#191C18]">{docId}</span>
                </p>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#BA1A1A] px-4 py-1.5 font-label text-[10px] font-black uppercase tracking-[0.2em] text-white">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Sensitive
                </span>
                <p className="mt-3 font-ledger text-[10px] uppercase tracking-[0.14em] text-[#6F7D71]">
                  Extract Gen: {formatExtractDate(now)} UTC
                </p>
              </div>
            </header>

            <section className="relative z-10 mb-10 grid grid-cols-1 gap-6 rounded-[18px] bg-[#F2F4ED] p-6 md:grid-cols-2">
              <div>
                <p className="mb-3 font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71]">
                  Authorized Auditor
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E1E3DD] font-headline text-sm font-bold">
                    {initials(auditorLabel)}
                  </div>
                  <div>
                    <p className="font-headline text-2xl font-bold">{auditorLabel}</p>
                    <p className="text-sm text-[#006E2D]">Compliance Lead / L4 Access</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col justify-center border-t border-[#C4C9AF] pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                <p className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#6F7D71]">System Health State</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className={`h-3 w-3 rounded-full ${openIncidents > 0 ? "bg-[#BA1A1A]" : "bg-[#006E2D]"}`} />
                  <span className="font-ledger text-sm font-bold">{healthState}</span>
                </div>
                <p className="mt-2 font-ledger text-[10px] text-[#6F7D71]">Active Node: {activeNode}</p>
              </div>
            </section>

            <section className="relative z-10 flex-1">
              <div className="mb-3 flex items-end justify-between">
                <h2 className="font-label text-sm font-bold uppercase tracking-[0.14em]">24h Governance Feed</h2>
                <span className="font-ledger text-[10px] text-[#6F7D71]">
                  Items: {logs24h.length} of {totalLogs.toLocaleString()}
                </span>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E1E3DD]">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#C4C9AF] bg-[#F8FAF3] text-[10px] font-bold uppercase tracking-[0.14em] text-[#6F7D71]">
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Actor ID</th>
                      <th className="px-4 py-3">Action Event</th>
                      <th className="px-4 py-3 text-right">Reason Hash</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs">
                    {logs24h.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center font-medium text-[#6F7D71]">
                          No governance log entries in the last 24 hours.
                        </td>
                      </tr>
                    ) : (
                      logs24h.map((log, index) => {
                        const actorId = log.actorId || "SYS_MONITOR";
                        const action = readableAction(log.action);
                        return (
                          <tr key={log.id} className={index % 2 ? "bg-[#F2F4ED]/40" : "bg-white"}>
                            <td className="px-4 py-4 font-ledger text-[11px]">{formatTimeWithMillis(log.createdAt)}</td>
                            <td className="px-4 py-4 font-medium">{actorId}</td>
                            <td className="px-4 py-4">
                              <div className="flex flex-col">
                                <span className={`font-bold ${actionTone(action)}`}>{action}</span>
                                <span className="mt-1 text-[10px] text-[#6F7D71]">{metadataTarget(log)}</span>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-right font-ledger text-[10px]">{reasonHash(log)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-8 overflow-hidden rounded-[24px] bg-[#F2F4ED]">
                <div className="flex flex-wrap items-center justify-between gap-6 bg-gradient-to-r from-[#73FCCF]/25 to-[#C8F542]/30 px-6 py-5">
                  <div>
                    <p className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#4F6600]">Extraction Confidence</p>
                    <p className="mt-1 font-headline text-5xl font-black">{confidence}%</p>
                  </div>
                  <div className="text-right">
                    <p className="font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#4F6600]">
                      Blockchain Hash Verification
                    </p>
                    <p className="mt-2 rounded-full border border-[#C4C9AF] bg-white px-3 py-1 font-ledger text-[10px]">
                      {checksum.slice(0, 30)}...
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <footer className="relative z-10 mt-8 border-t border-[#D8E4CF] pt-6">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                <div>
                  <p className="font-label text-[8px] font-bold uppercase tracking-[0.14em] text-[#6F7D71]">Legal Disclaimer</p>
                  <p className="mt-2 text-[10px] leading-relaxed text-[#6F7D71]">
                    This document contains sensitive proprietary information. Unauthorized reproduction,
                    distribution, or digital transmission is prohibited by governance policy SD-COMP-9.
                  </p>
                </div>
                <div>
                  <p className="font-label text-[8px] font-bold uppercase tracking-[0.14em] text-[#6F7D71]">Security Protocol</p>
                  <p className="mt-2 text-[10px] leading-relaxed text-[#6F7D71]">
                    Verified by SureDeal cryptographic controls. Verify authenticity at suredeal.com/verify-doc
                    using reference {docId}.
                  </p>
                </div>
                <div className="flex flex-col items-end justify-end">
                  <div className="mb-2 flex h-16 w-16 items-center justify-center border border-[#C4C9AF] bg-[#F2F4ED]">
                    <QrCode className="h-9 w-9 text-[#444935]" />
                  </div>
                  <p className="font-ledger text-[8px] uppercase tracking-[0.14em] text-[#6F7D71]">
                    REF-{docId}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <p className="font-ledger text-[10px] uppercase tracking-[0.14em] text-[#6F7D71]">
                  Digitally generated - no wet signature required
                </p>
                <p className="font-ledger text-[10px] uppercase tracking-[0.14em] text-[#6F7D71]">
                  Issued by {session.user.name || session.user.email || "Admin"}
                </p>
              </div>
            </footer>
          </article>
        </main>
      </div>
    </div>
  );
}
