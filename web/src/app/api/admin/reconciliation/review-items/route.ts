import { ReconciliationIssueStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listReconciliationReviewItems } from "@/lib/reconciliation-review";
import { hasAdminPermission } from "@/lib/rbac";

const VALID_STATUSES = new Set<ReconciliationIssueStatus>([
  "OPEN",
  "ACKNOWLEDGED",
  "HOLD",
  "APPROVED",
  "RESOLVED",
]);

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAdminPermission(session.user.role, "FINANCE_MANAGE")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const statusParam = req.nextUrl.searchParams.get("status") || "OPEN_QUEUE";
  const status =
    statusParam === "OPEN_QUEUE"
      ? "OPEN_QUEUE"
      : VALID_STATUSES.has(statusParam as ReconciliationIssueStatus)
        ? (statusParam as ReconciliationIssueStatus)
        : "OPEN_QUEUE";

  const items = await listReconciliationReviewItems({ status, limit: 200 });
  return NextResponse.json({ items });
}
