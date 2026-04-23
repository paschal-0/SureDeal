import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { verifyWebhookSignature } from "@/lib/payments";
import { db } from "@/lib/db";
import { sendOpsAlert } from "@/lib/ops-alert";
import {
  markEscrowFunded,
  markRefundCompleted,
  markRefundFailed,
  settleEscrowFromTransferWebhook,
  markPayoutFailed,
} from "@/lib/escrow-engine";
import { POST } from "./route";

vi.mock("@/lib/payments", () => ({
  verifyWebhookSignature: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  markEscrowFunded: vi.fn(),
  markRefundCompleted: vi.fn(),
  markRefundFailed: vi.fn(),
  settleEscrowFromTransferWebhook: vi.fn(),
  markPayoutFailed: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    providerWebhookEvent: {
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/ops-alert", () => ({
  sendOpsAlert: vi.fn(async () => undefined),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest(body: string, signature?: string): NextRequest {
  const headers = new Headers();
  if (signature) headers.set("x-paystack-signature", signature);

  return new Request("http://localhost/api/webhooks/paystack", {
    method: "POST",
    headers,
    body,
  }) as unknown as NextRequest;
}

describe("POST /api/webhooks/paystack", () => {
  const mockedVerifyWebhookSignature = vi.mocked(verifyWebhookSignature);
  const mockedMarkEscrowFunded = vi.mocked(markEscrowFunded);
  const mockedMarkRefundCompleted = vi.mocked(markRefundCompleted);
  const mockedMarkRefundFailed = vi.mocked(markRefundFailed);
  const mockedSettleEscrowFromTransferWebhook = vi.mocked(
    settleEscrowFromTransferWebhook
  );
  const mockedMarkPayoutFailed = vi.mocked(markPayoutFailed);
  const mockedSendOpsAlert = vi.mocked(sendOpsAlert);
  const mockedWebhookEventCreate = vi.mocked(db.providerWebhookEvent.create);
  const mockedWebhookEventUpdate = vi.mocked(db.providerWebhookEvent.update);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedWebhookEventCreate.mockResolvedValue({ id: "wh_evt_1" } as never);
    mockedWebhookEventUpdate.mockResolvedValue({ id: "wh_evt_1" } as never);
    mockedSendOpsAlert.mockResolvedValue(undefined);
  });

  it("returns 400 when signature is missing", async () => {
    const response = await POST(makeRequest("{}"));
    expect(response.status).toBe(400);
  });

  it("returns 401 when signature is invalid", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(false);

    const response = await POST(makeRequest("{}", "sig"));
    expect(response.status).toBe(401);
  });

  it("handles charge.success event", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "charge.success",
          data: { reference: "ESC-123", id: 1001, amount: 100000 },
        }),
        "sig"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedMarkEscrowFunded).toHaveBeenCalledWith("ESC-123", "1001", {
      paidAmountKobo: BigInt(100000),
    });
    expect(mockedWebhookEventUpdate).toHaveBeenCalled();
  });

  it("returns 500 when charge.success processing fails so provider can retry", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);
    mockedMarkEscrowFunded.mockRejectedValueOnce(new Error("db down"));

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "charge.success",
          data: { reference: "ESC-123", id: 1001, amount: 100000 },
        }),
        "sig"
      )
    );
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload.received).toBe(false);
    expect(mockedWebhookEventUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "FAILED",
        }),
      })
    );
    expect(mockedSendOpsAlert).toHaveBeenCalled();
  });

  it("short-circuits duplicate provider events", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);
    mockedWebhookEventCreate.mockRejectedValue({ code: "P2002" } as never);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "charge.success",
          data: { reference: "ESC-123", id: 1001, amount: 100000 },
        }),
        "sig"
      )
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.duplicate).toBe(true);
    expect(mockedMarkEscrowFunded).not.toHaveBeenCalled();
    expect(mockedWebhookEventUpdate).not.toHaveBeenCalled();
  });

  it("handles transfer.success event", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "transfer.success",
          data: { reference: "PAYOUT-123" },
        }),
        "sig"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedSettleEscrowFromTransferWebhook).toHaveBeenCalledWith(
      "PAYOUT-123"
    );
  });

  it("handles transfer.failed event", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "transfer.failed",
          data: { reference: "PAYOUT-456", status: "failed" },
        }),
        "sig"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedMarkPayoutFailed).toHaveBeenCalledWith("PAYOUT-456", "failed");
  });

  it("handles refund.success event", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "refund.success",
          data: { reference: "REF-123", status: "success" },
        }),
        "sig"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedMarkRefundCompleted).toHaveBeenCalledWith(
      "REF-123",
      "Refund confirmed by webhook"
    );
  });

  it("handles refund.failed event", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(
      makeRequest(
        JSON.stringify({
          event: "refund.failed",
          data: { refund_reference: "REF-999", status: "failed" },
        }),
        "sig"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedMarkRefundFailed).toHaveBeenCalledWith("REF-999", "failed");
  });

  it("returns 500 for malformed payload", async () => {
    mockedVerifyWebhookSignature.mockReturnValue(true);

    const response = await POST(makeRequest("{invalid_json", "sig"));
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload.received).toBe(false);
  });
});
