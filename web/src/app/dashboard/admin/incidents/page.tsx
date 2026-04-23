import { OpsIncidentSeverity, OpsIncidentStatus, Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { IncidentActions } from "@/app/dashboard/admin/incidents/actions-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

const OPEN_STATUSES: OpsIncidentStatus[] = ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "ESCALATED"];

function statusTone(status: OpsIncidentStatus) {
  if (status === "ESCALATED") return "bg-[#FFDAD6] text-[#93000A]";
  if (status === "ASSIGNED") return "bg-[#C8F542] text-[#566E00]";
  if (status === "ACKNOWLEDGED") return "bg-[#E7E9E2] text-[#444935]";
  if (status === "RESOLVED") return "bg-[#73FCCF] text-[#00513D]";
  return "bg-[#FFE0B2] text-[#9A4D00]";
}

function severityTone(severity: OpsIncidentSeverity) {
  return severity === "CRITICAL" ? "text-[#BA1A1A]" : "text-[#9A4D00]";
}

export default async function AdminIncidentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "OPERATIONS_RUN")) redirect("/unauthorized");

  const params = await searchParams;
  const where: Prisma.OpsIncidentWhereInput =
    params.status === "all"
      ? {}
      : params.status === "resolved"
        ? { status: { in: ["RESOLVED"] } }
        : { status: { in: OPEN_STATUSES } };

  const incidents = await db.opsIncident.findMany({
    where,
    include: {
      assignedTo: { select: { id: true, name: true, email: true } },
      acknowledgedBy: { select: { id: true, name: true, email: true } },
      escalatedBy: { select: { id: true, name: true, email: true } },
      resolvedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ severity: "desc" }, { updatedAt: "desc" }],
    take: 150,
  });

  return (
    <RoleScopedAdminShell
      role={role}
      title="Incident Console"
      subtitle="Acknowledge, assign, escalate, and resolve production incidents from observability alerts."
      activeHref="/dashboard/admin/incidents"
      tabs={[
        { label: "Open", href: "/dashboard/admin/incidents" },
        { label: "All", href: "/dashboard/admin/incidents?status=all", active: params.status === "all" },
        {
          label: "Resolved",
          href: "/dashboard/admin/incidents?status=resolved",
          active: params.status === "resolved",
        },
      ]}
    >
      <section className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[#747963] dark:text-[#8B97B5]">
                <th className="py-2">Alert</th>
                <th className="py-2">Severity</th>
                <th className="py-2">Status</th>
                <th className="py-2">Occurrences</th>
                <th className="py-2">Owner</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {incidents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-[#747963] dark:text-[#8B97B5]">
                    No incidents found.
                  </td>
                </tr>
              ) : (
                incidents.map((incident) => (
                  <tr key={incident.id} className="border-t border-[#E1E3DD] align-top dark:border-[#1B2540]">
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{incident.title}</p>
                      <p className="mt-1 max-w-xl text-xs text-[#747963] dark:text-[#8B97B5]">{incident.message}</p>
                      <p className="mt-1 text-[10px] text-[#747963] dark:text-[#8B97B5]">{incident.alertKey}</p>
                    </td>
                    <td className="py-3">
                      <span className={`text-xs font-bold uppercase ${severityTone(incident.severity)}`}>
                        {incident.severity}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${statusTone(incident.status)}`}>
                        {incident.status}
                      </span>
                    </td>
                    <td className="py-3 font-mono text-xs">{incident.occurrenceCount}</td>
                    <td className="py-3 text-xs">
                      {incident.assignedTo?.name || incident.assignedTo?.email || "Unassigned"}
                    </td>
                    <td className="py-3 text-right">
                      <IncidentActions incidentId={incident.id} actorId={session.user.id} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}
