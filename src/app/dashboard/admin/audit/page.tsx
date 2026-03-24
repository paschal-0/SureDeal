import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ArrowLeft, ClipboardList } from "lucide-react";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const { action } = await searchParams;

  const logs = await db.adminAuditLog.findMany({
    where: {
      ...(action ? { action } : {}),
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
    take: 100,
  });

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="mb-8">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-sd-primary-light" />
            Admin Audit Trail
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Immutable operational actions from admin and system jobs
          </p>
          <Link
            href="/dashboard/admin/finance"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2"
          >
            Go to finance exceptions
          </Link>
        </div>

        {logs.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <p className="text-lg font-semibold mb-2">No audit logs yet</p>
            <p className="text-sd-text-muted text-sm">No actions have been recorded.</p>
          </div>
        ) : (
          <div className="glass-card overflow-hidden divide-y divide-sd-border">
            {logs.map((log) => (
              <div key={log.id} className="p-4 sm:p-5">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">{log.action}</p>
                    <p className="text-xs text-sd-text-muted mt-1">
                      Actor:{" "}
                      {log.actor
                        ? `${log.actor.name || "Admin"} (${log.actor.email})`
                        : "System / Cron"}
                    </p>
                    <p className="text-xs text-sd-text-muted mt-1">
                      Target: {log.targetType || "n/a"} {log.targetId ? `(${log.targetId})` : ""}
                    </p>
                    {log.ipAddress && (
                      <p className="text-xs text-sd-text-muted mt-1">IP: {log.ipAddress}</p>
                    )}
                  </div>
                  <p className="text-xs text-sd-text-muted">
                    {new Date(log.createdAt).toLocaleString("en-NG")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
