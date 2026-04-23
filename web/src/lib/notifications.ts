import { EscrowStatus, NotificationType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import {
  getExpoPushTokenFromEndpoint,
  isWebPushConfigured,
  sendExpoPushNotification,
  sendWebPushNotification,
} from "@/lib/push";
import { sendSms } from "@/lib/sms";

interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
}

interface NotificationPreferenceFlags {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
}

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferenceFlags = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: false,
  pushEnabled: false,
};

function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null) return null;

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => toPrismaJsonValue(entry)) as Prisma.InputJsonArray;
  }

  if (typeof value === "object") {
    const normalized: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === "undefined") continue;
      normalized[key] = toPrismaJsonValue(entry);
    }
    return normalized as Prisma.InputJsonObject;
  }

  return String(value);
}

function dedupeUserIds(userIds: string[]) {
  return [...new Set(userIds.filter(Boolean))];
}

async function getNotificationPreferenceMap(userIds: string[]) {
  const dedupedUserIds = dedupeUserIds(userIds);
  if (dedupedUserIds.length === 0) {
    return new Map<string, NotificationPreferenceFlags>();
  }

  const rows = await db.notificationPreference.findMany({
    where: { userId: { in: dedupedUserIds } },
    select: {
      userId: true,
      inAppEnabled: true,
      emailEnabled: true,
      smsEnabled: true,
      pushEnabled: true,
    },
  });

  const map = new Map<string, NotificationPreferenceFlags>();
  for (const userId of dedupedUserIds) {
    map.set(userId, DEFAULT_NOTIFICATION_PREFERENCES);
  }

  for (const row of rows) {
    map.set(row.userId, {
      inAppEnabled: row.inAppEnabled,
      emailEnabled: row.emailEnabled,
      smsEnabled: row.smsEnabled,
      pushEnabled: row.pushEnabled,
    });
  }

  return map;
}

const EMAIL_NOTIFICATION_TYPES = new Set<NotificationType>([
  "ESCROW_FUNDED",
  "ESCROW_DELIVERED",
  "ESCROW_COMPLETED",
  "DISPUTE_OPENED",
  "DISPUTE_RESOLVED",
  "PAYOUT_SENT",
  "KYC_APPROVED",
  "KYC_REJECTED",
]);

const SMS_NOTIFICATION_TYPES = new Set<NotificationType>([
  "DISPUTE_OPENED",
  "DISPUTE_RESOLVED",
  "PAYOUT_SENT",
]);

const PUSH_NOTIFICATION_TYPES = new Set<NotificationType>([
  "ESCROW_FUNDED",
  "ESCROW_DELIVERED",
  "ESCROW_COMPLETED",
  "DISPUTE_OPENED",
  "DISPUTE_RESOLVED",
  "PAYOUT_SENT",
  "KYC_APPROVED",
  "KYC_REJECTED",
  "SYSTEM",
]);

function shouldSendNotificationEmails() {
  return process.env.EMAIL_NOTIFICATIONS_ENABLED !== "0";
}

function shouldSendNotificationSms() {
  return process.env.SMS_NOTIFICATIONS_ENABLED === "1";
}

function buildAbsoluteLink(relativeLink?: string) {
  if (!relativeLink) return null;
  const base =
    process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "http://localhost:3000";
  return `${base}${relativeLink}`;
}

async function sendNotificationEmails(
  notifications: NotificationInput[],
  preferencesByUserId: Map<string, NotificationPreferenceFlags>
) {
  if (!shouldSendNotificationEmails()) {
    return;
  }

  const emailEligible = notifications.filter((notification) =>
    EMAIL_NOTIFICATION_TYPES.has(notification.type) &&
    (preferencesByUserId.get(notification.userId)?.emailEnabled ?? true)
  );
  if (emailEligible.length === 0) {
    return;
  }

  const users = await db.user.findMany({
    where: {
      id: {
        in: dedupeUserIds(emailEligible.map((notification) => notification.userId)),
      },
    },
    select: {
      id: true,
      email: true,
      name: true,
    },
  });
  const usersById = new Map(users.map((user) => [user.id, user]));

  await Promise.allSettled(
    emailEligible.map(async (notification) => {
      const user = usersById.get(notification.userId);
      if (!user?.email) {
        return;
      }

      const absoluteLink = buildAbsoluteLink(notification.link);
      const greeting = user.name ? `Hi ${user.name},` : "Hi,";
      const textBody = [
        greeting,
        "",
        notification.message,
        absoluteLink ? `\nView details: ${absoluteLink}` : "",
        "",
        "Thanks,",
        "SureDeal",
      ]
        .filter(Boolean)
        .join("\n");

      await sendEmail({
        to: user.email,
        subject: `[SureDeal] ${notification.title}`,
        text: textBody,
        html: `
          <p>${greeting}</p>
          <p>${notification.message}</p>
          ${absoluteLink ? `<p><a href="${absoluteLink}">View details</a></p>` : ""}
          <p>Thanks,<br/>SureDeal</p>
        `,
      });
    })
  );
}

async function sendNotificationSms(
  notifications: NotificationInput[],
  preferencesByUserId: Map<string, NotificationPreferenceFlags>
) {
  if (!shouldSendNotificationSms()) {
    return;
  }

  const smsEligible = notifications.filter((notification) =>
    SMS_NOTIFICATION_TYPES.has(notification.type) &&
    (preferencesByUserId.get(notification.userId)?.smsEnabled ?? false)
  );
  if (smsEligible.length === 0) {
    return;
  }

  const users = await db.user.findMany({
    where: {
      id: {
        in: dedupeUserIds(smsEligible.map((notification) => notification.userId)),
      },
    },
    select: {
      id: true,
      phone: true,
      name: true,
    },
  });
  const usersById = new Map(users.map((user) => [user.id, user]));

  await Promise.allSettled(
    smsEligible.map(async (notification) => {
      const user = usersById.get(notification.userId);
      if (!user?.phone) {
        return;
      }

      const smsMessage = `[SureDeal] ${notification.title}: ${notification.message}`;
      await sendSms({
        to: user.phone,
        message: smsMessage.slice(0, 450),
      });
    })
  );
}

async function sendNotificationPush(
  notifications: NotificationInput[],
  preferencesByUserId: Map<string, NotificationPreferenceFlags>
) {
  const pushEligible = notifications.filter(
    (notification) =>
      PUSH_NOTIFICATION_TYPES.has(notification.type) &&
      (preferencesByUserId.get(notification.userId)?.pushEnabled ?? false)
  );
  if (pushEligible.length === 0) {
    return;
  }

  const subscriptions = await db.pushSubscription.findMany({
    where: {
      userId: {
        in: dedupeUserIds(pushEligible.map((notification) => notification.userId)),
      },
    },
    select: {
      id: true,
      userId: true,
      endpoint: true,
      p256dh: true,
      auth: true,
    },
  });
  if (subscriptions.length === 0) {
    return;
  }

  const subscriptionsByUserId = new Map<string, typeof subscriptions>();
  for (const subscription of subscriptions) {
    const bucket = subscriptionsByUserId.get(subscription.userId) || [];
    bucket.push(subscription);
    subscriptionsByUserId.set(subscription.userId, bucket);
  }

  const staleSubscriptionIds: string[] = [];
  const webPushAvailable = isWebPushConfigured();
  const dispatches = pushEligible.flatMap((notification) => {
    const targets = subscriptionsByUserId.get(notification.userId) || [];
    return targets.map(async (subscription) => {
      const expoPushToken = getExpoPushTokenFromEndpoint(subscription.endpoint);
      const result = expoPushToken
        ? await sendExpoPushNotification({
            expoPushToken,
            payload: {
              title: notification.title,
              message: notification.message,
              link: notification.link,
              type: notification.type,
              metadata: notification.metadata,
            },
          })
        : webPushAvailable
          ? await sendWebPushNotification({
              subscription: {
                endpoint: subscription.endpoint,
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
              payload: {
                title: notification.title,
                message: notification.message,
                link: notification.link,
                type: notification.type,
                metadata: notification.metadata,
              },
            })
          : { delivered: false, stale: false, skipped: true };

      if (result.stale) {
        staleSubscriptionIds.push(subscription.id);
      }
    });
  });

  await Promise.allSettled(dispatches);

  if (staleSubscriptionIds.length > 0) {
    await db.pushSubscription.deleteMany({
      where: {
        id: { in: [...new Set(staleSubscriptionIds)] },
      },
    });
  }
}

export async function notifyUsers(notifications: NotificationInput[]) {
  if (notifications.length === 0) {
    return;
  }

  const preferencesByUserId = await getNotificationPreferenceMap(
    notifications.map((notification) => notification.userId)
  );
  const inAppNotifications = notifications.filter(
    (notification) =>
      preferencesByUserId.get(notification.userId)?.inAppEnabled ?? true
  );

  try {
    if (inAppNotifications.length > 0) {
      await db.notification.createMany({
        data: inAppNotifications.map((notification) => ({
        userId: notification.userId,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        link: notification.link,
        metadata: notification.metadata
          ? (() => {
              const normalized = toPrismaJsonValue(notification.metadata);
              return normalized === null ? Prisma.JsonNull : normalized;
            })()
          : undefined,
        })),
      });
    }
  } catch (error) {
    logger.warn("Notification write failed", {
      count: inAppNotifications.length,
      error: error instanceof Error ? error.message : "unknown",
    });
    return;
  }

  try {
    await sendNotificationEmails(notifications, preferencesByUserId);
  } catch (error) {
    logger.warn("Notification email dispatch failed", {
      count: notifications.length,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  try {
    await sendNotificationSms(notifications, preferencesByUserId);
  } catch (error) {
    logger.warn("Notification SMS dispatch failed", {
      count: notifications.length,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  try {
    await sendNotificationPush(notifications, preferencesByUserId);
  } catch (error) {
    logger.warn("Notification push dispatch failed", {
      count: notifications.length,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function notifyEscrowCreated(params: {
  escrowId: string;
  title: string;
  buyerId: string;
  sellerId: string;
}) {
  const link = `/dashboard/escrows/${params.escrowId}`;

  await notifyUsers([
    {
      userId: params.buyerId,
      type: "ESCROW_CREATED",
      title: "Escrow created",
      message: `Your escrow "${params.title}" has been created and is awaiting payment.`,
      link,
      metadata: { escrowId: params.escrowId },
    },
    {
      userId: params.sellerId,
      type: "ESCROW_CREATED",
      title: "New escrow request",
      message: `A new escrow "${params.title}" has been created for you.`,
      link,
      metadata: { escrowId: params.escrowId },
    },
  ]);
}

export async function notifyEscrowFunded(params: {
  escrowId: string;
  title: string;
  buyerId: string;
  sellerId: string;
  amount: string;
  currency: string;
}) {
  const recipients = dedupeUserIds([params.buyerId, params.sellerId]);
  const link = `/dashboard/escrows/${params.escrowId}`;
  const amountText = `${params.currency} ${params.amount}`;

  await notifyUsers(
    recipients.map((userId) => ({
      userId,
      type: "ESCROW_FUNDED" as NotificationType,
      title: "Escrow funded",
      message: `Escrow "${params.title}" is now funded (${amountText}).`,
      link,
      metadata: { escrowId: params.escrowId, amount: params.amount, currency: params.currency },
    }))
  );
}

export async function notifyEscrowStatusChanged(params: {
  escrowId: string;
  title: string;
  status: EscrowStatus;
  buyerId: string;
  sellerId: string;
}) {
  const link = `/dashboard/escrows/${params.escrowId}`;
  const bothParties = dedupeUserIds([params.buyerId, params.sellerId]);

  if (params.status === EscrowStatus.DELIVERED) {
    await notifyUsers([
      {
        userId: params.buyerId,
        type: "ESCROW_DELIVERED",
        title: "Delivery marked",
        message: `Seller marked escrow "${params.title}" as delivered. Review and confirm if satisfied.`,
        link,
        metadata: { escrowId: params.escrowId },
      },
    ]);
    return;
  }

  if (params.status === EscrowStatus.COMPLETED) {
    await notifyUsers(
      bothParties.map((userId) => ({
        userId,
        type: "ESCROW_COMPLETED" as NotificationType,
        title: "Escrow completed",
        message: `Escrow "${params.title}" has been completed.`,
        link,
        metadata: { escrowId: params.escrowId },
      }))
    );
    return;
  }

  if (params.status === EscrowStatus.EXPIRED) {
    await notifyUsers(
      bothParties.map((userId) => ({
        userId,
        type: "ESCROW_EXPIRED" as NotificationType,
        title: "Escrow expired",
        message: `Escrow "${params.title}" expired before funding.`,
        link,
        metadata: { escrowId: params.escrowId },
      }))
    );
    return;
  }

  if (params.status === EscrowStatus.CANCELLED) {
    await notifyUsers(
      bothParties.map((userId) => ({
        userId,
        type: "SYSTEM" as NotificationType,
        title: "Escrow cancelled",
        message: `Escrow "${params.title}" was cancelled.`,
        link,
        metadata: { escrowId: params.escrowId },
      }))
    );
    return;
  }

  if (params.status === EscrowStatus.DISPUTED) {
    await notifyUsers(
      bothParties.map((userId) => ({
        userId,
        type: "DISPUTE_OPENED" as NotificationType,
        title: "Dispute opened",
        message: `A dispute has been opened on escrow "${params.title}".`,
        link,
        metadata: { escrowId: params.escrowId },
      }))
    );
    return;
  }

  if (
    params.status === EscrowStatus.RESOLVED_RELEASE ||
    params.status === EscrowStatus.RESOLVED_REFUND ||
    params.status === EscrowStatus.REFUNDED
  ) {
    await notifyUsers(
      bothParties.map((userId) => ({
        userId,
        type: "DISPUTE_RESOLVED" as NotificationType,
        title: "Dispute resolved",
        message:
          params.status === EscrowStatus.REFUNDED
            ? `Escrow "${params.title}" was refunded to the buyer.`
            : `Dispute outcome has been recorded for escrow "${params.title}".`,
        link,
        metadata: { escrowId: params.escrowId, status: params.status },
      }))
    );
    return;
  }

  if (params.status === EscrowStatus.SETTLED) {
    await notifyUsers([
      {
        userId: params.sellerId,
        type: "PAYOUT_SENT",
        title: "Payout sent",
        message: `Your payout for escrow "${params.title}" has been sent.`,
        link,
        metadata: { escrowId: params.escrowId },
      },
    ]);
  }
}
