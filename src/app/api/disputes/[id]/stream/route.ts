import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  getDisputeThreadState,
  markDisputeParticipantSeen,
} from "@/lib/dispute-thread";
import { logger } from "@/lib/logger";
import { sendOpsAlert } from "@/lib/ops-alert";

export const runtime = "nodejs";

function sse(event: string, payload: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const dispute = await db.dispute.findUnique({
    where: { id },
    select: {
      id: true,
      escrow: { select: { buyerId: true, sellerId: true } },
    },
  });
  if (!dispute) {
    return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
  }

  if (
    !canAccessDisputeThread({
      userId: session.user.id,
      role: session.user.role,
      buyerId: dispute.escrow.buyerId,
      sellerId: dispute.escrow.sellerId,
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const encoder = new TextEncoder();
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;
  let lastVersion = "";
  let consecutiveFailures = 0;
  let unstableAlertSent = false;
  let lastFailureAuditAt = 0;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = (event: string, payload: unknown) => {
        controller.enqueue(encoder.encode(sse(event, payload)));
      };

      const poll = async () => {
        if (stopped) return;
        try {
          await markDisputeParticipantSeen({
            disputeId: id,
            userId: session.user.id,
            typing: false,
          });
          const snapshot = await getDisputeThreadState({
            disputeId: id,
            viewerId: session.user.id,
            viewerRole: session.user.role,
          });
          if (!snapshot) {
            push("thread:error", { error: "Dispute unavailable" });
            return;
          }
          if (snapshot.version !== lastVersion) {
            lastVersion = snapshot.version;
            push("thread:update", snapshot);
          } else {
            push("thread:ping", { ts: Date.now() });
          }
          consecutiveFailures = 0;
        } catch (error) {
          consecutiveFailures += 1;
          const now = Date.now();
          if (now - lastFailureAuditAt >= 15_000) {
            lastFailureAuditAt = now;
            await db.adminAuditLog.create({
              data: {
                actorId: session.user.id,
                action: "system.dispute.stream.error",
                targetType: "dispute_stream",
                targetId: id,
                metadata: {
                  consecutiveFailures,
                  error: error instanceof Error ? error.message : "unknown",
                },
              },
            }).catch(() => undefined);
          }
          if (consecutiveFailures >= 3 && !unstableAlertSent) {
            unstableAlertSent = true;
            await db.adminAuditLog.create({
              data: {
                actorId: session.user.id,
                action: "system.dispute.stream.unstable",
                targetType: "dispute_stream",
                targetId: id,
                metadata: {
                  consecutiveFailures,
                  viewerId: session.user.id,
                },
              },
            }).catch(() => undefined);
            await sendOpsAlert({
              event: "dispute.stream.unstable",
              severity: "warning",
              message: "Dispute SSE stream is unstable for a participant session.",
              context: {
                disputeId: id,
                viewerId: session.user.id,
                consecutiveFailures,
              },
            });
          }
          logger.warn("Dispute stream polling failed", {
            disputeId: id,
            error: error instanceof Error ? error.message : "unknown",
          });
        }
      };

      push("thread:connected", { disputeId: id, ts: Date.now() });
      void poll();
      timer = setInterval(() => {
        void poll();
      }, 2000);
    },
    cancel() {
      stopped = true;
      if (timer) clearInterval(timer);
    },
  });

  req.signal.addEventListener("abort", () => {
    stopped = true;
    if (timer) clearInterval(timer);
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
