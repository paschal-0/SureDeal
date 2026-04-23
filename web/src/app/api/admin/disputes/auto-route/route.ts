import { NextRequest, NextResponse } from "next/server";
import { DisputeStatus, UserRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { db } from "@/lib/db";
import { bulkAssignDisputesByAdmin } from "@/lib/escrow-engine";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminAutoRouteDisputesSchema } from "@/lib/validations";

const HIGH_AMOUNT_KOBO = BigInt(100_000_000);
const OPEN_STATUSES: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const validated = adminAutoRouteDisputesSchema.parse(body);

    const disputes = await db.dispute.findMany({
      where: {
        id: { in: validated.disputeIds },
        status: { in: OPEN_STATUSES },
      },
      select: {
        id: true,
        reason: true,
        priority: true,
        riskLevel: true,
        queueTier: true,
        escrow: { select: { amount: true } },
      },
      orderBy: [{ priority: "desc" }, { riskScore: "desc" }, { createdAt: "asc" }],
    });

    const admins = await db.user.findMany({
      where: {
        role: { in: [UserRole.TRUST_ADMIN, UserRole.SUPER_ADMIN, UserRole.ADMIN] },
        accountState: "ACTIVE",
      },
      select: {
        id: true,
        role: true,
      },
    });

    if (admins.length === 0) {
      return NextResponse.json(
        { error: "No active trust admins available for auto-routing." },
        { status: 400 }
      );
    }

    const allAdminIds = admins.map((admin) => admin.id);
    const seniorAdminIds = admins
      .filter((admin) => admin.role === UserRole.SUPER_ADMIN || admin.role === UserRole.ADMIN)
      .map((admin) => admin.id);

    const workloadRows = await db.dispute.groupBy({
      by: ["assignedAdminId"],
      where: {
        assignedAdminId: { in: allAdminIds },
        status: { in: OPEN_STATUSES },
      },
      _count: { _all: true },
    });
    const workloads = new Map<string, number>();
    for (const row of workloadRows) {
      if (row.assignedAdminId) {
        workloads.set(row.assignedAdminId, row._count._all);
      }
    }

    const assignments = new Map<string, string[]>();

    for (const dispute of disputes) {
      const seniorOnly =
        dispute.reason === "FRAUD" ||
        dispute.priority === "CRITICAL" ||
        dispute.riskLevel === "CRITICAL" ||
        dispute.queueTier === "SENIOR_REVIEW" ||
        dispute.escrow.amount >= HIGH_AMOUNT_KOBO;

      const pool =
        seniorOnly && seniorAdminIds.length > 0 ? seniorAdminIds : allAdminIds;

      let selectedId = pool[0];
      let selectedLoad = workloads.get(selectedId) ?? 0;
      for (const candidateId of pool) {
        const load = workloads.get(candidateId) ?? 0;
        if (load < selectedLoad) {
          selectedId = candidateId;
          selectedLoad = load;
        }
      }

      const bucket = assignments.get(selectedId) ?? [];
      bucket.push(dispute.id);
      assignments.set(selectedId, bucket);
      workloads.set(selectedId, selectedLoad + 1);
    }

    let affectedCount = 0;
    for (const [assigneeId, disputeIds] of assignments.entries()) {
      const result = await bulkAssignDisputesByAdmin({
        disputeIds,
        assigneeId,
        adminId: session.user.id,
      });
      affectedCount += result.affectedCount;
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.assignment.auto_route",
      targetType: "dispute",
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        requestedDisputeIds: validated.disputeIds,
        routedCount: affectedCount,
        assignmentBuckets: [...assignments.entries()].map(([assigneeId, disputeIds]) => ({
          assigneeId,
          disputeIds,
        })),
      },
    });

    return NextResponse.json({
      message: "Auto-routing completed",
      routedCount: affectedCount,
      assignments: [...assignments.entries()].map(([assigneeId, disputeIds]) => ({
        assigneeId,
        disputeIds,
      })),
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "ZodError") {
        return NextResponse.json(
          { error: "Validation failed", details: error },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    logger.error("Admin dispute auto-route error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
