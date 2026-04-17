import { OpsIncidentStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";

export type IncidentWorkflowAction =
  | "ACKNOWLEDGE"
  | "ASSIGN"
  | "ESCALATE"
  | "RESOLVE"
  | "REOPEN";

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function recordOpsIncidentAlert(params: {
  alertKey: string;
  severity: "warning" | "critical";
  title: string;
  message: string;
  source?: string;
  context: Record<string, unknown>;
  now?: Date;
}) {
  const now = params.now || new Date();
  const existing = await db.opsIncident.findUnique({
    where: { alertKey: params.alertKey },
    select: {
      id: true,
      occurrenceCount: true,
      status: true,
    },
  });

  if (!existing) {
    return db.opsIncident.create({
      data: {
        alertKey: params.alertKey,
        severity: params.severity === "critical" ? "CRITICAL" : "WARNING",
        status: "OPEN",
        title: params.title,
        message: params.message,
        source: params.source,
        context: toJsonValue(params.context),
        firstSeenAt: now,
        lastSeenAt: now,
      },
    });
  }

  const shouldReopen = existing.status === "RESOLVED";
  return db.opsIncident.update({
    where: { id: existing.id },
    data: {
      severity: params.severity === "critical" ? "CRITICAL" : "WARNING",
      status: shouldReopen ? "OPEN" : existing.status,
      title: params.title,
      message: params.message,
      source: params.source,
      context: toJsonValue(params.context),
      occurrenceCount: existing.occurrenceCount + 1,
      lastSeenAt: now,
      ...(shouldReopen
        ? {
            resolvedAt: null,
            resolvedById: null,
            resolutionNote: null,
          }
        : {}),
    },
  });
}

export async function listOpsIncidents(params?: {
  status?: OpsIncidentStatus | "OPEN_QUEUE";
  limit?: number;
}) {
  const limit = Math.min(Math.max(params?.limit ?? 120, 1), 300);
  const where =
    params?.status === "OPEN_QUEUE"
      ? { status: { in: ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "ESCALATED"] as OpsIncidentStatus[] } }
      : params?.status
        ? { status: params.status }
        : {};

  return db.opsIncident.findMany({
    where,
    include: {
      assignedTo: { select: { id: true, name: true, email: true } },
      acknowledgedBy: { select: { id: true, name: true, email: true } },
      escalatedBy: { select: { id: true, name: true, email: true } },
      resolvedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ severity: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });
}

export async function applyIncidentWorkflowAction(params: {
  incidentId: string;
  actorId: string;
  action: IncidentWorkflowAction;
  assigneeId?: string;
  note?: string;
}) {
  const incident = await db.opsIncident.findUnique({
    where: { id: params.incidentId },
    select: {
      id: true,
      alertKey: true,
      title: true,
      status: true,
      assignedToId: true,
    },
  });

  if (!incident) {
    throw new Error("Incident not found.");
  }

  const now = new Date();
  const note = params.note?.trim() || null;

  let data: Prisma.OpsIncidentUncheckedUpdateInput;
  if (params.action === "ACKNOWLEDGE") {
    data = {
      status: "ACKNOWLEDGED",
      acknowledgedById: params.actorId,
      acknowledgedAt: now,
    };
  } else if (params.action === "ASSIGN") {
    if (!params.assigneeId) {
      throw new Error("Assignee is required.");
    }
    data = {
      status: "ASSIGNED",
      assignedToId: params.assigneeId,
    };
  } else if (params.action === "ESCALATE") {
    data = {
      status: "ESCALATED",
      escalatedById: params.actorId,
      escalatedAt: now,
      resolutionNote: note,
    };
  } else if (params.action === "RESOLVE") {
    data = {
      status: "RESOLVED",
      resolvedById: params.actorId,
      resolvedAt: now,
      resolutionNote: note,
    };
  } else {
    data = {
      status: "OPEN",
      resolvedAt: null,
      resolvedById: null,
      resolutionNote: null,
    };
  }

  const updated = await db.opsIncident.update({
    where: { id: params.incidentId },
    data,
  });

  if (params.action === "ASSIGN" && params.assigneeId && params.assigneeId !== params.actorId) {
    await notifyUsers([
      {
        userId: params.assigneeId,
        type: "SYSTEM",
        title: "Incident assigned",
        message: `You were assigned incident ${incident.alertKey}.`,
        link: "/dashboard/admin/incidents",
        metadata: {
          incidentId: incident.id,
          alertKey: incident.alertKey,
          title: incident.title,
        },
      },
    ]);
  }

  return updated;
}
