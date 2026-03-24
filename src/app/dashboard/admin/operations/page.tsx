import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Activity } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminOperationsRunner } from "./runner-client";

const OPS_ACTIONS = [
  "admin.lifecycle.run",
  "system.lifecycle.run",
  "admin.reconciliation.run",
  "system.reconciliation.run",
] as const;

function formatActorName(log: {
  actor: { name: string | null; email: string } | null;
}) {
  if (!log.actor) return "System / Cron";
  return `${log.actor.name || "Admin"} (${log.actor.email})`;
}

function toSummaryPreview(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return null;
  const record = metadata as Record<string, unknown>;
  if (!("summary" in record)) return null;
  try {
    return JSON.stringify(record.summary, null, 2);
  } catch {
    return null;
  }
}

export default async function AdminOperationsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const logs = await db.adminAuditLog.findMany({
    where: {
      action: { in: [...OPS_ACTIONS] },
    },
    include: {
      actor: {
        select: {
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="w-6 h-6 text-sd-primary-light" />
            Admin Operations
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Run lifecycle/reconciliation jobs and review recent execution logs.
          </p>
          <Link
            href="/dashboard/admin/audit"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2"
          >
            Go to full audit trail
          </Link>
          <Link
            href="/dashboard/admin/finance"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2 ml-4"
          >
            Go to finance exceptions
          </Link>
        </div>

        <AdminOperationsRunner />

        <div className="glass-card overflow-hidden">
          <div className="p-5 border-b border-sd-border">
            <h2 className="text-lg font-semibold">Recent Operations</h2>
            <p className="text-sd-text-muted text-sm mt-1">
              Last {logs.length} lifecycle/reconciliation run events
            </p>
          </div>
          {logs.length === 0 ? (
            <div className="p-5 text-sm text-sd-text-muted">
              No operation logs yet.
            </div>
          ) : (
            <div className="divide-y divide-sd-border">
              {logs.map((log) => {
                const summaryPreview = toSummaryPreview(log.metadata);
                return (
                  <div key={log.id} className="p-4 sm:p-5">
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-sm font-semibold">{log.action}</p>
                        <p className="text-xs text-sd-text-muted">
                          Actor: {formatActorName(log)}
                        </p>
                        {summaryPreview && (
                          <pre className="text-[11px] overflow-x-auto bg-sd-bg-dark/60 border border-sd-border rounded-lg p-2 mt-2">
                            {summaryPreview}
                          </pre>
                        )}
                      </div>
                      <p className="text-xs text-sd-text-muted">
                        {new Date(log.createdAt).toLocaleString("en-NG")}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
