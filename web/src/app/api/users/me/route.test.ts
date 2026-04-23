import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isEncryptedValue } from "@/lib/encryption";
import { resolveBankAccount } from "@/lib/payments";
import { GET, PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/payments", () => ({
  NIGERIAN_BANKS: [{ name: "Guaranty Trust Bank", code: "058" }],
  resolveBankAccount: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

function makePatchRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/users/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

function makeGetRequest(): NextRequest {
  return new Request("http://localhost/api/users/me", {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("/api/users/me", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedResolveBankAccount = vi.mocked(resolveBankAccount);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await GET(makeGetRequest());
    expect(response.status).toBe(401);
  });

  it("PATCH returns 409 when phone is already in use", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.user.findFirst.mockResolvedValue({ id: "user_2" } as never);

    const response = await PATCH(
      makePatchRequest({
        phone: "08012345678",
      })
    );

    expect(response.status).toBe(409);
  });

  it("PATCH resolves bank account name before saving", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.user.findFirst.mockResolvedValue(null as never);
    mockedResolveBankAccount.mockResolvedValue({
      accountName: "Jane Doe",
    } as never);
    mockedDb.user.update.mockResolvedValue({
      id: "user_1",
      bankCode: "058",
      bankName: "Guaranty Trust Bank",
      bankAccountNo: "0123456789",
      bankAccountName: "Jane Doe",
    } as never);

    const response = await PATCH(
      makePatchRequest({
        bankCode: "058",
        bankAccountNo: "0123456789",
      })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedResolveBankAccount).toHaveBeenCalledWith({
      accountNumber: "0123456789",
      bankCode: "058",
    });
    expect(mockedDb.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          bankCode: "058",
          bankName: "Guaranty Trust Bank",
          bankAccountNo: expect.any(String),
          bankAccountName: expect.any(String),
        }),
      })
    );
    const updatePayload = mockedDb.user.update.mock.calls[0]?.[0];
    expect(
      isEncryptedValue(updatePayload?.data?.bankAccountNo as string | null | undefined)
    ).toBe(true);
    expect(
      isEncryptedValue(updatePayload?.data?.bankAccountName as string | null | undefined)
    ).toBe(true);
    expect(payload.user.bankAccountName).toBe("Jane Doe");
  });

  it("PATCH returns 400 when bank verification fails", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.user.findFirst.mockResolvedValue(null as never);
    mockedResolveBankAccount.mockRejectedValue(new Error("provider error"));

    const response = await PATCH(
      makePatchRequest({
        bankCode: "058",
        bankAccountNo: "0123456789",
      })
    );
    expect(response.status).toBe(400);
  });

  it("PATCH returns 400 for invalid bank code", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.user.findFirst.mockResolvedValue(null as never);

    const response = await PATCH(
      makePatchRequest({
        bankCode: "999",
        bankAccountNo: "0123456789",
      })
    );
    expect(response.status).toBe(400);
  });
});
