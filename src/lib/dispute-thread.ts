import { AttachmentModerationStatus, DisputeStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

export const THREAD_WRITABLE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

function uniqueIds(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))];
}

export function canPostInDisputeStatus(status: DisputeStatus) {
  return THREAD_WRITABLE_STATUSES.includes(status);
}

export function canAccessDisputeThread(params: {
  userId: string;
  role?: string;
  buyerId: string;
  sellerId: string;
}) {
  return (
    hasAdminPermission(params.role, "DISPUTE_MANAGE") ||
    params.userId === params.buyerId ||
    params.userId === params.sellerId
  );
}

export async function ensureDisputeParticipantStates(params: {
  disputeId: string;
  participantIds: string[];
}) {
  const ids = uniqueIds(params.participantIds);
  await Promise.all(
    ids.map((participantId) =>
      db.disputeParticipantState.upsert({
        where: {
          disputeId_userId: {
            disputeId: params.disputeId,
            userId: participantId,
          },
        },
        create: {
          disputeId: params.disputeId,
          userId: participantId,
          unreadCount: 0,
        },
        update: {},
      })
    )
  );
}

export async function markDisputeParticipantSeen(params: {
  disputeId: string;
  userId: string;
  typing?: boolean;
}) {
  const now = new Date();
  const typingUntil = params.typing ? new Date(now.getTime() + 15_000) : null;
  return db.disputeParticipantState.upsert({
    where: {
      disputeId_userId: {
        disputeId: params.disputeId,
        userId: params.userId,
      },
    },
    create: {
      disputeId: params.disputeId,
      userId: params.userId,
      unreadCount: 0,
      lastSeenAt: now,
      typingUntil,
    },
    update: {
      lastSeenAt: now,
      typingUntil,
    },
  });
}

export async function markDisputeThreadRead(params: {
  disputeId: string;
  userId: string;
}) {
  const now = new Date();
  return db.disputeParticipantState.upsert({
    where: {
      disputeId_userId: {
        disputeId: params.disputeId,
        userId: params.userId,
      },
    },
    create: {
      disputeId: params.disputeId,
      userId: params.userId,
      unreadCount: 0,
      lastReadAt: now,
      lastSeenAt: now,
      typingUntil: null,
    },
    update: {
      unreadCount: 0,
      lastReadAt: now,
      lastSeenAt: now,
      typingUntil: null,
    },
  });
}

export async function incrementDisputeUnreadCounts(params: {
  disputeId: string;
  recipientIds: string[];
}) {
  const ids = uniqueIds(params.recipientIds);
  await Promise.all(
    ids.map(async (recipientId) => {
      await db.disputeParticipantState.upsert({
        where: {
          disputeId_userId: {
            disputeId: params.disputeId,
            userId: recipientId,
          },
        },
        create: {
          disputeId: params.disputeId,
          userId: recipientId,
          unreadCount: 1,
        },
        update: {
          unreadCount: { increment: 1 },
        },
      });
    })
  );
}

function jsonRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function dueForParticipant(params: {
  status: DisputeStatus;
  role: "BUYER" | "SELLER" | "ADMIN";
  firstResponseDueAt: Date | null;
  evidenceDueAt: Date | null;
  resolutionDueAt: Date | null;
}) {
  if (params.role === "ADMIN") {
    if (params.status === "OPEN") return params.firstResponseDueAt || params.resolutionDueAt;
    return params.resolutionDueAt;
  }
  if (params.status === "EVIDENCE_REQUESTED") {
    return params.evidenceDueAt || params.resolutionDueAt;
  }
  if (params.status === "ESCALATED") {
    return params.resolutionDueAt;
  }
  return params.resolutionDueAt;
}

function attachmentVisible(params: {
  status: AttachmentModerationStatus;
  uploadedById: string;
  viewerId: string;
  isAdmin: boolean;
}) {
  if (params.isAdmin) return true;
  if (params.uploadedById === params.viewerId) return true;
  return params.status === "APPROVED";
}

export async function getDisputeThreadState(params: {
  disputeId: string;
  viewerId: string;
  viewerRole?: string;
}) {
  const dispute = await db.dispute.findUnique({
    where: { id: params.disputeId },
    include: {
      escrow: {
        select: {
          id: true,
          title: true,
          buyerId: true,
          sellerId: true,
          buyer: { select: { id: true, name: true, email: true } },
          seller: { select: { id: true, name: true, email: true } },
        },
      },
      assignedAdmin: {
        select: { id: true, name: true, email: true },
      },
      messages: {
        include: {
          author: { select: { id: true, name: true, email: true } },
          attachments: {
            include: {
              uploadedBy: { select: { id: true, name: true, email: true } },
              moderatedBy: { select: { id: true, name: true, email: true } },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "asc" },
        take: 300,
      },
      events: {
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "asc" },
        take: 400,
      },
      participantStates: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!dispute) return null;

  const allowed = canAccessDisputeThread({
    userId: params.viewerId,
    role: params.viewerRole,
    buyerId: dispute.escrow.buyerId,
    sellerId: dispute.escrow.sellerId,
  });
  if (!allowed) return null;

  const isAdmin = hasAdminPermission(params.viewerRole, "DISPUTE_MANAGE");
  const participants = uniqueIds([
    dispute.escrow.buyerId,
    dispute.escrow.sellerId,
    dispute.assignedAdminId || undefined,
  ]);
  await ensureDisputeParticipantStates({
    disputeId: dispute.id,
    participantIds: participants,
  });

  const refreshedStates = await db.disputeParticipantState.findMany({
    where: { disputeId: dispute.id, userId: { in: participants } },
  });
  const stateByUserId = new Map(refreshedStates.map((item) => [item.userId, item]));
  const now = Date.now();

  const participantView = participants.map((participantId) => {
    const role: "BUYER" | "SELLER" | "ADMIN" =
      participantId === dispute.escrow.buyerId
        ? "BUYER"
        : participantId === dispute.escrow.sellerId
          ? "SELLER"
          : "ADMIN";
    const user =
      participantId === dispute.escrow.buyerId
        ? dispute.escrow.buyer
        : participantId === dispute.escrow.sellerId
          ? dispute.escrow.seller
          : dispute.assignedAdmin;
    const state = stateByUserId.get(participantId);
    const dueAt = dueForParticipant({
      status: dispute.status,
      role,
      firstResponseDueAt: dispute.firstResponseDueAt,
      evidenceDueAt: dispute.evidenceDueAt,
      resolutionDueAt: dispute.resolutionDueAt,
    });
    return {
      userId: participantId,
      role,
      name: user?.name || null,
      email: user?.email || null,
      unreadCount: state?.unreadCount || 0,
      isOnline: state?.lastSeenAt ? now - state.lastSeenAt.getTime() <= 45_000 : false,
      isTyping: state?.typingUntil ? state.typingUntil.getTime() > now : false,
      dueAt: dueAt?.toISOString() || null,
      dueInSeconds: dueAt ? Math.floor((dueAt.getTime() - now) / 1000) : null,
    };
  });

  const messages = dispute.messages.map((message) => {
    const attachments = message.attachments
      .filter((attachment) =>
        attachmentVisible({
          status: attachment.moderationStatus,
          uploadedById: attachment.uploadedById,
          viewerId: params.viewerId,
          isAdmin,
        })
      )
      .map((attachment) => ({
        id: attachment.id,
        fileName: attachment.fileName,
        fileType: attachment.fileType,
        fileSize: attachment.fileSize,
        moderationStatus: attachment.moderationStatus,
        moderationReason: attachment.moderationReason,
        uploadedById: attachment.uploadedById,
        createdAt: attachment.createdAt,
        downloadUrl: `/api/disputes/${dispute.id}/messages/attachments/${attachment.id}/download`,
      }));

    return {
      id: message.id,
      authorRole: message.authorRole,
      author: message.author,
      message: message.message,
      metadata: jsonRecord(message.metadata),
      attachments,
      createdAt: message.createdAt,
    };
  });

  const events = dispute.events.map((event) => ({
    id: event.id,
    eventType: event.eventType,
    title: event.title,
    detail: event.detail,
    actor: event.actor,
    metadata: jsonRecord(event.metadata),
    createdAt: event.createdAt,
  }));

  const latestMessageAt = messages[messages.length - 1]?.createdAt?.getTime() || 0;
  const latestEventAt = events[events.length - 1]?.createdAt?.getTime() || 0;
  const latestPresenceAt = Math.max(
    0,
    ...participantView.map((participant) => {
      const state = stateByUserId.get(participant.userId);
      return state?.updatedAt.getTime() || 0;
    })
  );
  const viewerState = stateByUserId.get(params.viewerId);
  const unreadCount = viewerState?.unreadCount || 0;

  return {
    dispute: {
      id: dispute.id,
      escrowId: dispute.escrow.id,
      escrowTitle: dispute.escrow.title,
      status: dispute.status,
      canPost: canPostInDisputeStatus(dispute.status),
      firstResponseDueAt: dispute.firstResponseDueAt,
      evidenceDueAt: dispute.evidenceDueAt,
      resolutionDueAt: dispute.resolutionDueAt,
      assignedAdminId: dispute.assignedAdminId,
    },
    messages,
    events,
    participants: participantView,
    unreadCount,
    version: `${dispute.status}:${latestMessageAt}:${latestEventAt}:${latestPresenceAt}:${unreadCount}:${messages.length}:${events.length}`,
  };
}

export async function attachPendingFilesToMessage(params: {
  disputeId: string;
  messageId: string;
  attachmentIds: string[];
  actorId: string;
  actorIsAdmin: boolean;
}) {
  const ids = uniqueIds(params.attachmentIds);
  if (ids.length === 0) return [];

  const attachments = await db.disputeMessageAttachment.findMany({
    where: {
      id: { in: ids },
      disputeId: params.disputeId,
      messageId: null,
    },
  });
  if (attachments.length !== ids.length) {
    throw new Error("Some attachments are invalid or already linked.");
  }

  if (!params.actorIsAdmin) {
    const invalid = attachments.some((item) => item.uploadedById !== params.actorId);
    if (invalid) {
      throw new Error("Only your pending attachments can be linked to your message.");
    }
  }

  await db.disputeMessageAttachment.updateMany({
    where: {
      id: { in: ids },
      disputeId: params.disputeId,
      messageId: null,
    },
    data: {
      messageId: params.messageId,
    },
  });

  return db.disputeMessageAttachment.findMany({
    where: {
      id: { in: ids },
    },
  });
}
