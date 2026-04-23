import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/mailer";
import { sendExpoPushNotification, sendWebPushNotification } from "@/lib/push";
import { sendSms } from "@/lib/sms";
import {
  notifyEscrowCreated,
  notifyEscrowFunded,
  notifyEscrowStatusChanged,
} from "./notifications";

vi.mock("@/lib/db", () => ({
  db: {
    notificationPreference: {
      findMany: vi.fn(),
    },
    pushSubscription: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
    notification: {
      createMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/push", () => ({
  isWebPushConfigured: vi.fn(() => true),
  sendWebPushNotification: vi.fn(),
  sendExpoPushNotification: vi.fn(),
  getExpoPushTokenFromEndpoint: vi.fn((endpoint: string) => {
    if (!endpoint.startsWith("https://expo.push/token/")) return null;
    return decodeURIComponent(endpoint.replace("https://expo.push/token/", ""));
  }),
}));

vi.mock("@/lib/sms", () => ({
  sendSms: vi.fn(),
}));

describe("notifications service", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedSendEmail = vi.mocked(sendEmail);
  const mockedSendWebPush = vi.mocked(sendWebPushNotification);
  const mockedSendExpoPush = vi.mocked(sendExpoPushNotification);
  const mockedSendSms = vi.mocked(sendSms);

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMS_NOTIFICATIONS_ENABLED = "0";
    mockedDb.notificationPreference.findMany.mockResolvedValue([]);
    mockedDb.pushSubscription.findMany.mockResolvedValue([]);
    mockedDb.pushSubscription.deleteMany.mockResolvedValue({ count: 0 } as never);
    mockedDb.user.findMany.mockResolvedValue([
      {
        id: "buyer_1",
        email: "buyer@example.com",
        phone: "2348011111111",
        name: "Buyer One",
      },
      {
        id: "seller_1",
        email: "seller@example.com",
        phone: "2348022222222",
        name: "Seller One",
      },
    ] as never);
    mockedSendWebPush.mockResolvedValue({
      delivered: true,
      stale: false,
      skipped: false,
    } as never);
    mockedSendExpoPush.mockResolvedValue({
      delivered: true,
      stale: false,
      skipped: false,
    } as never);
  });

  it("writes escrow created notifications for buyer and seller", async () => {
    await notifyEscrowCreated({
      escrowId: "esc_1",
      title: "MacBook Sale",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    expect(mockedDb.notification.createMany).toHaveBeenCalledTimes(1);
    const payload = mockedDb.notification.createMany.mock.calls[0]?.[0];
    expect(payload?.data).toHaveLength(2);
    expect(mockedSendEmail).not.toHaveBeenCalled();
    expect(mockedSendSms).not.toHaveBeenCalled();
    expect(mockedSendWebPush).not.toHaveBeenCalled();
  });

  it("writes escrow funded notifications for both parties", async () => {
    await notifyEscrowFunded({
      escrowId: "esc_1",
      title: "MacBook Sale",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      amount: "100000",
      currency: "NGN",
    });

    expect(mockedDb.notification.createMany).toHaveBeenCalledTimes(1);
    const payload = mockedDb.notification.createMany.mock.calls[0]?.[0];
    expect(payload?.data).toHaveLength(2);
    expect(payload?.data[0]?.type).toBe("ESCROW_FUNDED");
    expect(mockedSendEmail).toHaveBeenCalledTimes(2);
    expect(mockedSendSms).not.toHaveBeenCalled();
    expect(mockedSendWebPush).not.toHaveBeenCalled();
  });

  it("writes delivered notification only to buyer", async () => {
    await notifyEscrowStatusChanged({
      escrowId: "esc_1",
      title: "MacBook Sale",
      status: "DELIVERED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    const payload = mockedDb.notification.createMany.mock.calls[0]?.[0];
    expect(payload?.data).toHaveLength(1);
    expect(payload?.data[0]?.userId).toBe("buyer_1");
    expect(payload?.data[0]?.type).toBe("ESCROW_DELIVERED");
    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    expect(mockedSendSms).not.toHaveBeenCalled();
    expect(mockedSendWebPush).not.toHaveBeenCalled();
  });

  it("sends SMS for critical events when enabled", async () => {
    process.env.SMS_NOTIFICATIONS_ENABLED = "1";
    mockedDb.notificationPreference.findMany.mockResolvedValue([
      {
        userId: "buyer_1",
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: true,
      },
      {
        userId: "seller_1",
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: true,
      },
    ] as never);

    await notifyEscrowStatusChanged({
      escrowId: "esc_1",
      title: "MacBook Sale",
      status: "DISPUTED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    expect(mockedSendSms).toHaveBeenCalledTimes(2);
  });

  it("sends device push notifications when enabled and subscription exists", async () => {
    mockedDb.notificationPreference.findMany.mockResolvedValue([
      {
        userId: "buyer_1",
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: true,
      },
    ] as never);
    mockedDb.pushSubscription.findMany.mockResolvedValue([
      {
        id: "push_1",
        userId: "buyer_1",
        endpoint: "https://push.example/buyer",
        p256dh: "p256dh",
        auth: "auth",
      },
    ] as never);

    await notifyEscrowStatusChanged({
      escrowId: "esc_1",
      title: "MacBook Sale",
      status: "DELIVERED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    expect(mockedSendWebPush).toHaveBeenCalledTimes(1);
  });

  it("sends Expo push notifications when a mobile subscription exists", async () => {
    mockedDb.notificationPreference.findMany.mockResolvedValue([
      {
        userId: "buyer_1",
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: true,
      },
    ] as never);
    mockedDb.pushSubscription.findMany.mockResolvedValue([
      {
        id: "push_mobile_1",
        userId: "buyer_1",
        endpoint:
          "https://expo.push/token/ExponentPushToken%5Babc123xyz%5D",
        p256dh: "expo",
        auth: "expo-mobile",
      },
    ] as never);

    await notifyEscrowStatusChanged({
      escrowId: "esc_1",
      title: "MacBook Sale",
      status: "DELIVERED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    expect(mockedSendExpoPush).toHaveBeenCalledTimes(1);
    expect(mockedSendWebPush).not.toHaveBeenCalled();
  });

  it("removes stale push subscriptions", async () => {
    mockedDb.notificationPreference.findMany.mockResolvedValue([
      {
        userId: "buyer_1",
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: true,
      },
    ] as never);
    mockedDb.pushSubscription.findMany.mockResolvedValue([
      {
        id: "push_1",
        userId: "buyer_1",
        endpoint: "https://push.example/buyer",
        p256dh: "p256dh",
        auth: "auth",
      },
    ] as never);
    mockedSendWebPush.mockResolvedValueOnce({
      delivered: false,
      stale: true,
      skipped: false,
    } as never);

    await notifyEscrowStatusChanged({
      escrowId: "esc_1",
      title: "MacBook Sale",
      status: "DELIVERED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });

    expect(mockedDb.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["push_1"] },
      },
    });
  });

  it("respects in-app notification preference opt-out", async () => {
    mockedDb.notificationPreference.findMany.mockResolvedValue([
      {
        userId: "buyer_1",
        inAppEnabled: false,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: false,
      },
      {
        userId: "seller_1",
        inAppEnabled: false,
        emailEnabled: true,
        smsEnabled: false,
        pushEnabled: false,
      },
    ] as never);

    await notifyEscrowFunded({
      escrowId: "esc_1",
      title: "MacBook Sale",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      amount: "100000",
      currency: "NGN",
    });

    expect(mockedDb.notification.createMany).not.toHaveBeenCalled();
    expect(mockedSendEmail).toHaveBeenCalledTimes(2);
  });
});
