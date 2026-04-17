import { OpsIncidentStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listOpsIncidents } from "@/lib/ops-incidents";
import { hasAdminPermission } from "@/lib/rbac";

const VALID_STATUSES = new Set<OpsIncidentStatus>([
  "OPEN",
  "ACKNOWLEDGED",
  "ASSIGNED",
  "ESCALATED",
  "RESOLVED",
]);

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAdminPermission(session.user.role, "OPERATIONS_RUN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const statusParam = req.nextUrl.searchParams.get("status") || "OPEN_QUEUE";
  const status =
    statusParam === "OPEN_QUEUE"
      ? "OPEN_QUEUE"
      : VALID_STATUSES.has(statusParam as OpsIncidentStatus)
        ? (statusParam as OpsIncidentStatus)
        : "OPEN_QUEUE";

  const incidents = await listOpsIncidents({ status, limit: 200 });
  return NextResponse.json({ incidents });
}
