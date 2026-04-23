import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import {
  canAccessDisputeThread,
  canPostInDisputeStatus,
  getDisputeThreadState,
} from "@/lib/dispute-thread";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    dispute: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/notifications", () => ({
  notifyUsers: vi.fn(),
}));

vi.mock("@/lib/dispute-thread", () => ({
  canAccessDisputeThread: vi.fn(),
  canPostInDisputeStatus: vi.fn(),
  getDisputeThreadState: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeGetRequest(url = "http://localhost/api/disputes/dsp_1/messages") {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

function makePostRequest(
  body: Record<string, unknown>,
  url = "http://localhost/api/disputes/dsp_1/messages"
) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("dispute messages route", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedNotifyUsers = vi.mocked(notifyUsers);
  const mockedCanAccessDisputeThread = vi.mocked(canAccessDisputeThread);
  const mockedCanPostInDisputeStatus = vi.mocked(canPostInDisputeStatus);
  const mockedGetDisputeThreadState = vi.mocked(getDisputeThreadState);

  beforeEach(() => {
    vi.clearAllMocks();

    mockedCanAccessDisputeThread.mockReturnValue(true);
    mockedCanPostInDisputeStatus.mockReturnValue(true);
    mockedGetDisputeThreadState.mockResolvedValue({
      dispute: {
        id: "dsp_1",
        escrowId: "esc_1",
        escrowTitle: "Phone sale",
        status: "OPEN",
        canPost: true,
        firstResponseDueAt: null,
        evidenceDueAt: null,
        resolutionDueAt: null,
        assignedAdminId: "admin_1",
      },
      messages: [],
      events: [],
      participants: [],
      unreadCount: 0,
      version: "v1",
    } as never);
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest({ message: "hello" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns snapshot for authorized participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrow: { buyerId: "buyer_1", sellerId: "seller_1" },
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.version).toBe("v1");
    expect(mockedGetDisputeThreadState).toHaveBeenCalledTimes(1);
  });

  it("blocks posting when dispute thread is read-only", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedCanPostInDisputeStatus.mockReturnValue(false);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrowId: "esc_1",
      status: "RESOLVED_BUYER",
      assignedAdminId: "admin_1",
      escrow: {
        id: "esc_1",
        title: "Phone sale",
        buyerId: "buyer_1",
        sellerId: "seller_1",
      },
    } as never);

    const response = await POST(makePostRequest({ message: "need update" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload.error).toMatch(/read-only/i);
  });

  it("creates a dispute message and notifies counterparties", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrowId: "esc_1",
      status: "OPEN",
      assignedAdminId: "admin_1",
      escrow: {
        id: "esc_1",
        title: "Phone sale",
        buyerId: "buyer_1",
        sellerId: "seller_1",
      },
    } as never);

    const tx = {
      disputeParticipantState: {
        createMany: vi.fn().mockResolvedValue({ count: 3 }),
        upsert: vi.fn().mockResolvedValue({
          id: "state_1",
        }),
        update: vi.fn().mockResolvedValue({
          id: "state_2",
        }),
      },
      disputeMessage: {
        create: vi.fn().mockResolvedValue({
          id: "msg_1",
          message: "Please check proof.",
          authorRole: "BUYER",
          author: { id: "buyer_1", name: "Buyer", email: "buyer@example.com" },
        }),
      },
      disputeMessageAttachment: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      dispute: {
        update: vi.fn().mockResolvedValue({ id: "dsp_1" }),
      },
      disputeEvent: {
        create: vi.fn().mockResolvedValue({ id: "evt_1" }),
      },
    };

    mockedDb.$transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)
    );
    mockedGetDisputeThreadState.mockResolvedValue({
      dispute: {
        id: "dsp_1",
        escrowId: "esc_1",
        escrowTitle: "Phone sale",
        status: "OPEN",
        canPost: true,
        firstResponseDueAt: null,
        evidenceDueAt: null,
        resolutionDueAt: null,
        assignedAdminId: "admin_1",
      },
      messages: [
        {
          id: "msg_1",
          message: "Please check proof.",
          authorRole: "BUYER",
          createdAt: new Date().toISOString(),
          author: {
            id: "buyer_1",
            name: "Buyer",
            email: "buyer@example.com",
          },
          metadata: {},
          attachments: [],
        },
      ],
      events: [],
      participants: [],
      unreadCount: 0,
      version: "v2",
    } as never);

    const response = await POST(makePostRequest({ message: "Please check proof." }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.message).toBe("Dispute message sent");
    expect(tx.disputeMessage.create).toHaveBeenCalledTimes(1);
    expect(tx.disputeEvent.create).toHaveBeenCalledTimes(1);
    expect(mockedNotifyUsers).toHaveBeenCalledTimes(1);
  });
});

