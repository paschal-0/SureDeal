import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isEncryptedValue } from "@/lib/encryption";
import { getCurrentKycSessionForUser, recordKycSessionCreated } from "@/lib/kyc-flow";
import { createKycVerificationSession } from "@/lib/kyc-provider";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/kyc-provider", () => ({
  createKycVerificationSession: vi.fn(),
}));

vi.mock("@/lib/kyc-flow", () => ({
  getCurrentKycSessionForUser: vi.fn(),
  recordKycSessionCreated: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

function makeRequest(
  method: "GET" | "POST",
  body?: Record<string, unknown>
): NextRequest {
  return new Request("http://localhost/api/kyc/session", {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }) as unknown as NextRequest;
}

describe("/api/kyc/session", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedCreateSession = vi.mocked(createKycVerificationSession);
  const mockedGetCurrent = vi.mocked(getCurrentKycSessionForUser);
  const mockedRecordCreated = vi.mocked(recordKycSessionCreated);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns current kyc state and latest session", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "usr_1" } } as never);
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      kycStatus: "PENDING",
    } as never);
    mockedGetCurrent.mockResolvedValueOnce({
      sessionId: "KYC-1",
      status: "PENDING",
      provider: "mock",
      iframeUrl: "data:text/html,ok",
      reference: null,
      expiresAt: null,
      id: "log_1",
      createdAt: new Date(),
      raw: null,
    } as never);

    const response = await GET(makeRequest("GET"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.kycStatus).toBe("PENDING");
    expect(payload.session.sessionId).toBe("KYC-1");
  });

  it("POST creates kyc session and sets user to pending", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "usr_1" } } as never);
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      name: "Demo User",
      email: "demo@example.com",
      kycStatus: "NONE",
    } as never);
    mockedCreateSession.mockResolvedValueOnce({
      provider: "mock",
      sessionId: "KYC-1",
      iframeUrl: "data:text/html,ok",
      reference: "KYCREF-1",
    } as never);

    const response = await POST(
      makeRequest("POST", { bvn: "12345678901", documentType: "NIN" })
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.session.sessionId).toBe("KYC-1");
    expect(mockedDb.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "usr_1" },
        data: expect.objectContaining({
          kycStatus: "PENDING",
          bvn: expect.any(String),
        }),
      })
    );
    const updatePayload = mockedDb.user.update.mock.calls[0]?.[0];
    expect(isEncryptedValue(updatePayload?.data?.bvn as string | null | undefined)).toBe(true);
    expect(mockedRecordCreated).toHaveBeenCalled();
  });
});
