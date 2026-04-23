import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

function toCsv(rows: Array<Record<string, string | number>>) {
  if (rows.length === 0) return "metric,value\n";
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((header) => JSON.stringify(String(row[header] ?? ""))).join(","));
  }
  return lines.join("\n");
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminPermission(session.user.role, "AUDIT_READ")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const searchParams = req.nextUrl.searchParams;
  const format = searchParams.get("format");

  const [noneKyc, pendingKyc, verifiedKyc, rejectedKyc, totalEscrows] = await Promise.all([
    db.user.count({ where: { kycStatus: "NONE" } }),
    db.user.count({ where: { kycStatus: "PENDING" } }),
    db.user.count({ where: { kycStatus: "VERIFIED" } }),
    db.user.count({ where: { kycStatus: "REJECTED" } }),
    db.escrow.count(),
  ]);

  const report = {
    generatedAt: new Date().toISOString(),
    usersByKyc: {
      NONE: noneKyc,
      PENDING: pendingKyc,
      VERIFIED: verifiedKyc,
      REJECTED: rejectedKyc,
    },
    totalEscrows,
  };

  if (format === "csv") {
    const csv = toCsv([
      { metric: "generated_at", value: report.generatedAt },
      { metric: "users_none_kyc", value: noneKyc },
      { metric: "users_pending_kyc", value: pendingKyc },
      { metric: "users_verified_kyc", value: verifiedKyc },
      { metric: "users_rejected_kyc", value: rejectedKyc },
      { metric: "total_escrows", value: totalEscrows },
    ]);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=compliance-report.csv",
      },
    });
  }

  return NextResponse.json({
    message: "Compliance report generated",
    report,
  });
}
