import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    dispute: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    disputeMessage: {
      create: vi.fn(),
    },
    disputeEvent: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/notifications", () => ({
  notifyUsers: vi.fn(),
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

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        disputeMessage: {
          create: mockedDb.disputeMessage.create,
        },
        dispute: {
          update: mockedDb.dispute.update,
        },
        disputeEvent: {
          create: mockedDb.disputeEvent.create,
        },
      };
      return callback(tx as never);
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest({ message: "hello" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns messages and events for authorized participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrowId: "esc_1",
      status: "OPEN",
      escrow: { buyerId: "buyer_1", sellerId: "seller_1" },
      messages: [],
      events: [],
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.messages).toEqual([]);
    expect(payload.events).toEqual([]);
  });

  it("creates a thread message for dispute participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrowId: "esc_1",
      status: "OPEN",
      escrow: {
        id: "esc_1",
        title: "Phone sale",
        buyerId: "buyer_1",
        sellerId: "seller_1",
      },
    } as never);
    mockedDb.disputeMessage.create.mockResolvedValue({
      id: "msg_1",
      message: "Please check attached proofs.",
      authorRole: "BUYER",
      author: { id: "buyer_1", name: "Buyer", email: "buyer@example.com" },
    } as never);
    mockedDb.dispute.update.mockResolvedValue({ id: "dsp_1" } as never);
    mockedDb.disputeEvent.create.mockResolvedValue({ id: "evt_1" } as never);

    const response = await POST(
      makePostRequest({ message: "Please check attached proofs." }),
      {
        params: Promise.resolve({ id: "dsp_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.message).toBe("Dispute message sent");
    expect(mockedDb.disputeMessage.create).toHaveBeenCalledTimes(1);
    expect(mockedNotifyUsers).toHaveBeenCalledTimes(1);
  });
});
