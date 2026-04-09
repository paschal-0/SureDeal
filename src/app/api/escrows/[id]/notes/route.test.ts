import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { consumeRateLimit } from "@/lib/rate-limit";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
    escrowNote: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/notifications", () => ({
  notifyUsers: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 19,
    retryAfterMs: 1000,
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

function makeGetRequest(url: string): NextRequest {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/notes", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("/api/escrows/[id]/notes", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedNotifyUsers = vi.mocked(notifyUsers);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated GET requests", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeGetRequest("http://localhost/api/escrows/esc_1/notes"), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 403 when requester is not escrow participant", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      title: "Phone order",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);

    const response = await GET(makeGetRequest("http://localhost/api/escrows/esc_1/notes"), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns paginated notes for authorized user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      title: "Phone order",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);
    mockedDb.escrowNote.findMany.mockResolvedValue([
      {
        id: "note_1",
        content: "Shipping out tomorrow",
        createdAt: new Date("2026-03-20T10:00:00.000Z"),
        author: {
          id: "seller_1",
          name: "Seller",
          email: "seller@example.com",
        },
      },
    ] as never);
    mockedDb.escrowNote.count.mockResolvedValue(1 as never);

    const response = await GET(
      makeGetRequest("http://localhost/api/escrows/esc_1/notes?page=2&limit=10"),
      {
        params: Promise.resolve({ id: "esc_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.total).toBe(1);
    expect(payload.page).toBe(2);
    expect(mockedDb.escrowNote.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
      })
    );
  });

  it("creates note and notifies counterparty", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      title: "Phone order",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);
    mockedDb.escrowNote.create.mockResolvedValue({
      id: "note_1",
      content: "Will confirm package once delivered",
      author: {
        id: "buyer_1",
        name: "Buyer",
        email: "buyer@example.com",
      },
    } as never);

    const response = await POST(
      makePostRequest({ content: "   Will confirm package once delivered   " }),
      {
        params: Promise.resolve({ id: "esc_1" }),
      }
    );

    expect(response.status).toBe(201);
    expect(mockedConsumeRateLimit).toHaveBeenCalledTimes(1);
    expect(mockedDb.escrowNote.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          content: "Will confirm package once delivered",
        }),
      })
    );
    expect(mockedNotifyUsers).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          userId: "seller_1",
          type: "SYSTEM",
        }),
      ])
    );
  });

  it("returns 429 when note creation is rate limited", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      title: "Phone order",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 15000,
    } as never);

    const response = await POST(makePostRequest({ content: "Quick update" }), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(429);
    expect(mockedDb.escrowNote.create).not.toHaveBeenCalled();
  });
});
