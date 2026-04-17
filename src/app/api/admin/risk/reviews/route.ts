import { RiskReviewCaseStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listRiskReviewCases } from "@/lib/risk-review";
import { hasAdminPermission } from "@/lib/rbac";

const VALID_STATUSES = new Set<RiskReviewCaseStatus>([
  "OPEN",
  "ACKNOWLEDGED",
  "STEP_UP_REQUIRED",
  "TEMP_BLOCKED",
  "APPROVED",
  "REJECTED",
]);

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const statusParam = req.nextUrl.searchParams.get("status") || "OPEN_QUEUE";
  const status =
    statusParam === "OPEN_QUEUE"
      ? "OPEN_QUEUE"
      : VALID_STATUSES.has(statusParam as RiskReviewCaseStatus)
        ? (statusParam as RiskReviewCaseStatus)
        : "OPEN_QUEUE";

  const cases = await listRiskReviewCases({ status, limit: 200 });
  return NextResponse.json({ cases });
}
