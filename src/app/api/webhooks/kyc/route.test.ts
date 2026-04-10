import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import {
  applyKycVerificationResult,
  normalizeKycWebhookPayload,
  verifyKycWebhookSignature,
} from "@/lib/kyc-flow";
import { POST } from "./route";

vi.mock("@/lib/kyc-flow", () => ({
  applyKycVerificationResult: vi.fn(),
  normalizeKycWebhookPayload: vi.fn(),
  verifyKycWebhookSignature: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

function makeRequest(body: string, signature = "sig"): NextRequest {
  return new Request("http://localhost/api/webhooks/kyc", {
    method: "POST",
    headers: {
      "x-kyc-signature": signature,
      "content-type": "application/json",
    },
    body,
  }) as unknown as NextRequest;
}

describe("POST /api/webhooks/kyc", () => {
  const mockedVerify = vi.mocked(verifyKycWebhookSignature);
  const mockedNormalize = vi.mocked(normalizeKycWebhookPayload);
  const mockedApply = vi.mocked(applyKycVerificationResult);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedVerify.mockReturnValue(true);
  });

  it("returns 401 on invalid signature", async () => {
    mockedVerify.mockReturnValueOnce(false);

    const response = await POST(makeRequest(JSON.stringify({})));
    expect(response.status).toBe(401);
  });

  it("applies webhook result", async () => {
    mockedNormalize.mockReturnValueOnce({
      sessionId: "KYC-1",
      userId: "usr_1",
      status: "verified",
      reason: undefined,
      provider: "mock",
      raw: {},
    } as never);
    mockedApply.mockResolvedValueOnce({
      userId: "usr_1",
      kycStatus: "VERIFIED",
    } as never);

    const response = await POST(
      makeRequest(JSON.stringify({ sessionId: "KYC-1", status: "verified" }))
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.kycStatus).toBe("VERIFIED");
    expect(mockedApply).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "KYC-1",
        providerStatus: "verified",
      })
    );
  });
});
