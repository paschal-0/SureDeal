import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { resolveDisputeByAdmin } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { resolveDisputeSchema } from "@/lib/validations";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `admin:dispute:resolve:${session.user.id}:${ip}`,
      limit: 30,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many dispute resolution attempts. Please try again later." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    const body = await req.json();
    const validated = resolveDisputeSchema.parse({
      ...body,
      disputeId: id,
    });

    return await runIdempotentJson<Record<string, unknown>>({
      key: req.headers.get("idempotency-key"),
      actorId: session.user.id,
      scope: `admin:dispute:resolve:${id}`,
      fingerprint: {
        ...validated,
        adminId: session.user.id,
      },
      execute: async () => {
        const result = await resolveDisputeByAdmin({
          disputeId: id,
          decision: validated.decision,
          notes: validated.notes,
          adminId: session.user.id,
        });

        await writeAdminAuditLog({
          actorId: session.user.id,
          action: "admin.dispute.resolve",
          targetType: "dispute",
          targetId: id,
          ipAddress: ip,
          userAgent: req.headers.get("user-agent") || undefined,
          metadata: {
            decision: validated.decision,
            notes: validated.notes,
            refundPolicy: result.refundPolicy ?? null,
          },
        });

        return {
          status: 200,
          body: {
            message: "Dispute resolved",
            result,
          },
        };
      },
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
    logger.error("Resolve dispute error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

