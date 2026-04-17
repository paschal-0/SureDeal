import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { createEscrowOrInvite, getUserEscrows } from "@/lib/escrow-engine";
import { sendEmail } from "@/lib/mailer";
import { runRiskAssessment } from "@/lib/risk-engine";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/escrow-engine", () => ({
  createEscrowOrInvite: vi.fn(),
  getUserEscrows: vi.fn(),
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/risk-engine", () => ({
  runRiskAssessment: vi.fn(),
  getRiskDecisionHttpStatus: vi.fn((action: string) =>
    action === "MANUAL_REVIEW_HOLD" ? 423 : 403
  ),
  buildRiskBlockedResponse: vi.fn((decision: { action: string }) => ({
    error: "Blocked by risk controls",
    code: `RISK_${decision.action}`,
  })),
}));

vi.mock("@/lib/idempotency", () => ({
  runIdempotentJson: vi.fn(async ({ execute }) => {
    const result = await execute();
    return Response.json(result.body, { status: result.status });
  }),
}));

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/escrows", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

function makeGetRequest(url: string): NextRequest {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

const validBody = {
  title: "Laptop Sale",
  amount: 80000,
  currency: "NGN",
  category: "PRODUCT",
  initiatorRole: "BUYER",
  counterpartyEmail: "seller@example.com",
  sellerEmail: "seller@example.com",
  inspectionPeriod: 3,
};

describe("POST /api/escrows", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedCreateEscrowOrInvite = vi.mocked(createEscrowOrInvite);
  const mockedSendEmail = vi.mocked(sendEmail);
  const mockedRunRiskAssessment = vi.mocked(runRiskAssessment);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.KYC_REQUIRED_MIN_AMOUNT_NGN;
    delete process.env.SANCTIONS_EMAIL_BLOCKLIST;
    delete process.env.SANCTIONS_DOMAIN_BLOCKLIST;
    mockedSendEmail.mockResolvedValue(true as never);
    mockedRunRiskAssessment.mockResolvedValue({
      action: "ALLOW",
      event: "ESCROW_CREATE",
      score: 0,
      summary: "allow",
      actorId: "buyer_1",
      subjectUserId: "buyer_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [],
    } as never);
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest(validBody));
    expect(response.status).toBe(401);
  });

  it("returns 403 for high-value escrow when KYC is not verified", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "100000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "PENDING",
      } as never)
      .mockResolvedValueOnce(null as never);

    const response = await POST(makePostRequest({ ...validBody, amount: 120000 }));
    expect(response.status).toBe(403);
  });

  it("returns 403 for low-value escrow when KYC is not verified", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "NONE",
      } as never)
      .mockResolvedValueOnce(null as never);

    const response = await POST(
      makePostRequest({
        ...validBody,
        amount: 10000,
      })
    );
    const payload = await response.json();
    expect(response.status).toBe(403);
    expect(payload.action?.href).toBe("/dashboard/kyc");
  });

  it("creates escrow for high-value transaction when KYC is verified", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "100000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "VERIFIED",
      } as never)
      .mockResolvedValueOnce({
        id: "seller_1",
        email: "seller@example.com",
        kycStatus: "VERIFIED",
        accountState: "ACTIVE",
        emailVerified: new Date("2026-04-01T00:00:00.000Z"),
      } as never);
    mockedCreateEscrowOrInvite.mockResolvedValue({
      kind: "escrow_created",
      escrow: { id: "esc_1" },
    } as never);

    const response = await POST(makePostRequest({ ...validBody, amount: 120000 }));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.escrow.id).toBe("esc_1");
    expect(mockedCreateEscrowOrInvite).toHaveBeenCalledTimes(1);
  });

  it("returns risk step-up response when deterministic rules block escrow creation", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "VERIFIED",
      } as never)
      .mockResolvedValueOnce(null as never);
    mockedRunRiskAssessment.mockResolvedValueOnce({
      action: "REQUIRE_STEP_UP",
      event: "ESCROW_CREATE",
      score: 49,
      summary: "risk step-up",
      actorId: "buyer_1",
      subjectUserId: "buyer_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [{ ruleId: "device.new_fingerprint", points: 8, reason: "new device" }],
    } as never);

    const response = await POST(makePostRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(403);
    expect(payload.code).toBe("RISK_REQUIRE_STEP_UP");
    expect(mockedCreateEscrowOrInvite).not.toHaveBeenCalled();
  });

  it("creates escrow without KYC check below threshold", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "200000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "VERIFIED",
      } as never)
      .mockResolvedValueOnce(null as never);
    mockedCreateEscrowOrInvite.mockResolvedValue({
      kind: "escrow_created",
      escrow: { id: "esc_low" },
    } as never);

    const response = await POST(
      makePostRequest({
        ...validBody,
        amount: 80000,
      })
    );

    expect(response.status).toBe(201);
    expect(mockedDb.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it("returns 202 with invite metadata when counterparty does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "VERIFIED",
      } as never)
      .mockResolvedValueOnce(null as never);
    mockedCreateEscrowOrInvite.mockResolvedValue({
      kind: "invite_sent",
      invite: {
        id: "inv_1",
        counterpartyEmail: "seller@example.com",
        initiatorName: "Buyer One",
        initiatorRole: "BUYER",
        title: "Laptop Sale",
        amountInKobo: BigInt(12000000),
        currency: "NGN",
        category: "PRODUCT",
        expiresAt: new Date("2026-04-09T00:00:00.000Z"),
        sendCount: 1,
      },
    } as never);

    const response = await POST(makePostRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(202);
    expect(payload.invitationSent).toBe(true);
    expect(payload.invitationEmailDispatched).toBe(true);
    expect(payload.invite.counterpartyEmail).toBe("seller@example.com");
    expect(mockedCreateEscrowOrInvite).toHaveBeenCalledTimes(1);
  });

  it("returns delivery-failed message when invite email dispatch fails", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique
      .mockResolvedValueOnce({
        id: "buyer_1",
        email: "buyer@example.com",
        kycStatus: "VERIFIED",
      } as never)
      .mockResolvedValueOnce(null as never);
    mockedCreateEscrowOrInvite.mockResolvedValue({
      kind: "invite_sent",
      invite: {
        id: "inv_2",
        counterpartyEmail: "seller2@example.com",
        initiatorName: "Buyer Two",
        initiatorRole: "BUYER",
        title: "Camera Sale",
        amountInKobo: BigInt(8000000),
        currency: "NGN",
        category: "PRODUCT",
        expiresAt: new Date("2026-04-10T00:00:00.000Z"),
        sendCount: 1,
      },
    } as never);
    mockedSendEmail.mockRejectedValueOnce(new Error("provider blocked"));

    const response = await POST(
      makePostRequest({
        ...validBody,
        title: "Camera Sale",
        counterpartyEmail: "seller2@example.com",
        sellerEmail: "seller2@example.com",
        amount: 80000,
      })
    );
    const payload = await response.json();

    expect(response.status).toBe(202);
    expect(payload.invitationSent).toBe(true);
    expect(payload.invitationEmailDispatched).toBe(false);
    expect(payload.message).toContain("Invitation was created, but email delivery failed");
    expect(payload.invitationEmailError).toContain("provider blocked");
  });

  it("blocks escrow when initiator is sanctions-listed", async () => {
    process.env.SANCTIONS_EMAIL_BLOCKLIST = "buyer@example.com";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "buyer_1",
      email: "buyer@example.com",
      kycStatus: "VERIFIED",
    } as never);

    const response = await POST(makePostRequest(validBody));

    expect(response.status).toBe(403);
    expect(mockedCreateEscrowOrInvite).not.toHaveBeenCalled();
  });
});

describe("GET /api/escrows", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedGetUserEscrows = vi.mocked(getUserEscrows);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeGetRequest("http://localhost/api/escrows"));
    expect(response.status).toBe(401);
  });

  it("passes validated query filters to getUserEscrows", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedGetUserEscrows.mockResolvedValue({
      escrows: [],
      total: 0,
      page: 2,
      totalPages: 1,
    } as never);

    const response = await GET(
      makeGetRequest(
        "http://localhost/api/escrows?status=FUNDED&role=seller&page=2&limit=25&q=phone"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedGetUserEscrows).toHaveBeenCalledWith("buyer_1", {
      status: "FUNDED",
      role: "seller",
      page: 2,
      limit: 25,
      q: "phone",
      includeAll: false,
      userIdFilter: undefined,
    });
  });

  it("sanitizes invalid paging and role params", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedGetUserEscrows.mockResolvedValue({
      escrows: [],
      total: 0,
      page: 1,
      totalPages: 1,
    } as never);

    const response = await GET(
      makeGetRequest(
        "http://localhost/api/escrows?status=UNKNOWN&role=admin&page=-9&limit=999&q=   "
      )
    );

    expect(response.status).toBe(200);
    expect(mockedGetUserEscrows).toHaveBeenCalledWith("buyer_1", {
      status: undefined,
      role: "both",
      page: 1,
      limit: 50,
      q: undefined,
      includeAll: false,
      userIdFilter: undefined,
    });
  });

  it("allows admin scope=all listing with optional userId filter", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedGetUserEscrows.mockResolvedValue({
      escrows: [],
      total: 0,
      page: 3,
      totalPages: 1,
    } as never);

    const response = await GET(
      makeGetRequest(
        "http://localhost/api/escrows?scope=all&userId=buyer_44&status=FUNDED&page=3&limit=15"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedGetUserEscrows).toHaveBeenCalledWith("admin_1", {
      status: "FUNDED",
      role: "both",
      page: 3,
      limit: 15,
      q: undefined,
      includeAll: true,
      userIdFilter: "buyer_44",
    });
  });

  it("ignores scope=all when requester is not admin", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedGetUserEscrows.mockResolvedValue({
      escrows: [],
      total: 0,
      page: 1,
      totalPages: 1,
    } as never);

    const response = await GET(
      makeGetRequest("http://localhost/api/escrows?scope=all&userId=buyer_44")
    );

    expect(response.status).toBe(200);
    expect(mockedGetUserEscrows).toHaveBeenCalledWith("buyer_1", {
      status: undefined,
      role: "both",
      page: 1,
      limit: 10,
      q: undefined,
      includeAll: false,
      userIdFilter: undefined,
    });
  });
});
