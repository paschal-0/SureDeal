import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { db } from "@/lib/db";
import { initiateEscrowPayout } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { isRiskBlockedError } from "@/lib/risk-engine";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `escrow:settle:${session.user.id}:${id}:${ip}`,
      limit: 20,
      windowMs: 10 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many settlement attempts. Please try again later." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    return await runIdempotentJson<Record<string, unknown>>({
      key: req.headers.get("idempotency-key"),
      actorId: session.user.id,
      scope: `escrow:settle:${id}`,
      fingerprint: { escrowId: id },
      execute: async () => {
        const escrow = await db.escrow.findUnique({
          where: { id },
          select: { id: true, buyerId: true },
        });

        if (!escrow) {
          return { status: 404, body: { error: "Escrow not found" } };
        }

        const isAdmin = hasAdminPermission(session.user.role, "ESCROW_FORCE_ACTIONS");
        const isBuyer = escrow.buyerId === session.user.id;
        if (!isAdmin && !isBuyer) {
          return {
            status: 403,
            body: { error: "Only the buyer or an admin can trigger settlement" },
          };
        }

        const result = await initiateEscrowPayout(id, {
          initiatedById: session.user.id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") || undefined,
          source: "api.escrow.settle",
        });
        if (hasAdminPermission(session.user.role, "ESCROW_FORCE_ACTIONS")) {
          await writeAdminAuditLog({
            actorId: session.user.id,
            action: "admin.escrow.settle.trigger",
            targetType: "escrow",
            targetId: id,
            ipAddress: ip,
            userAgent: req.headers.get("user-agent") || undefined,
            metadata: {
              initiated: result.initiated,
              settled: result.settled,
              requiresApproval:
                typeof (result as Record<string, unknown>).requiresApproval === "boolean"
                  ? (result as Record<string, unknown>).requiresApproval
                  : false,
            },
          });
        }
        return {
          status: 200,
          body: {
            message: result.initiated
              ? "Payout initiated"
              : "No new payout initiated",
            result,
          },
        };
      },
    });
  } catch (error) {
    if (isRiskBlockedError(error)) {
      return NextResponse.json(error.payload, { status: error.status });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Settle escrow error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

