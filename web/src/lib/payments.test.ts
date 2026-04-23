import crypto from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadPaymentsModule() {
  vi.resetModules();
  process.env.PAYSTACK_SECRET_KEY = "sk_test_123";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  return import("./payments");
}

describe("payments adapter", () => {
  const originalFetch = global.fetch;
  const originalPaystackSecret = process.env.PAYSTACK_SECRET_KEY;
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.PAYSTACK_SECRET_KEY = originalPaystackSecret;
    process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
  });

  it("initializes payment with default callback URL and custom metadata", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        status: true,
        message: "ok",
        data: {
          authorization_url: "https://paystack.test/redirect",
          access_code: "AC_123",
          reference: "ESC_123",
        },
      }),
    })) as unknown as typeof fetch;

    const result = await payments.initializePayment({
      email: "buyer@example.com",
      amount: 120000,
      reference: "ESC_123",
      metadata: { escrowId: "esc_1" },
    });

    expect(result).toEqual({
      authorizationUrl: "https://paystack.test/redirect",
      accessCode: "AC_123",
      reference: "ESC_123",
    });

    const [, init] = vi.mocked(global.fetch).mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string) as {
      callback_url: string;
      metadata: Record<string, unknown>;
    };
    expect(body.callback_url).toBe("http://localhost:3000/escrow/payment/verify");
    expect(body.metadata).toMatchObject({
      escrowId: "esc_1",
    });
  });

  it("maps verifyPayment response fields", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        status: true,
        message: "ok",
        data: {
          id: 11,
          status: "success",
          reference: "REF_1",
          amount: 10000,
          currency: "NGN",
          channel: "card",
          paid_at: "2026-01-01T00:00:00.000Z",
          customer: { email: "buyer@example.com" },
          metadata: {},
        },
      }),
    })) as unknown as typeof fetch;

    const result = await payments.verifyPayment("REF_1");

    expect(result).toEqual({
      reference: "REF_1",
      status: "success",
      verified: true,
      amount: 10000,
      currency: "NGN",
      channel: "card",
      paidAt: "2026-01-01T00:00:00.000Z",
      customerEmail: "buyer@example.com",
      metadata: {},
    });
  });

  it("supports transfer recipient and transfer initiation", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: { recipient_code: "RCP_1", name: "Seller", type: "nuban" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: {
            reference: "TRF_1",
            status: "success",
            transfer_code: "TRC_1",
            amount: 9000,
          },
        }),
      }) as unknown as typeof fetch;

    const recipient = await payments.createTransferRecipient({
      name: "Seller One",
      accountNumber: "0123456789",
      bankCode: "058",
    });
    const transfer = await payments.initiateTransfer({
      recipientCode: recipient,
      amount: 9000,
      reference: "TRF_1",
      reason: "Escrow payout",
    });

    expect(recipient).toBe("RCP_1");
    expect(transfer).toEqual({
      transferCode: "TRC_1",
      reference: "TRF_1",
      status: "success",
    });
  });

  it("supports bank resolve and transfer/refund verification calls", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: {
            account_number: "0123456789",
            account_name: "Seller One",
            bank_id: 1,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: { reference: "TRF_2", status: "success" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: { reference: "RFD_2", status: "processed" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          status: true,
          message: "ok",
          data: { reference: "RFD_2", status: "success" },
        }),
      }) as unknown as typeof fetch;

    const account = await payments.resolveBankAccount({
      accountNumber: "0123456789",
      bankCode: "058",
    });
    const transfer = await payments.verifyTransfer("TRF_2");
    const initiatedRefund = await payments.initiateRefund({
      transaction: "TXN_1",
      amount: 8000,
      merchantNote: "m",
      customerNote: "c",
    });
    const verifiedRefund = await payments.verifyRefund("RFD_2");

    expect(account).toEqual({ accountName: "Seller One" });
    expect(transfer).toEqual({ reference: "TRF_2", status: "success" });
    expect(initiatedRefund).toEqual({ reference: "RFD_2", status: "processed" });
    expect(verifiedRefund).toEqual({ reference: "RFD_2", status: "success" });
  });

  it("fetches provider available balance from Paystack", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        status: true,
        message: "ok",
        data: [
          { currency: "USD", balance: 10 },
          { currency: "NGN", balance: 1234567 },
        ],
      }),
    })) as unknown as typeof fetch;

    const balance = await payments.getProviderAvailableBalanceKobo("NGN");
    expect(balance).toBe(BigInt(1234567));
  });

  it("throws descriptive error when Paystack API call fails", async () => {
    const payments = await loadPaymentsModule();
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => "internal error",
    })) as unknown as typeof fetch;

    await expect(
      payments.initializePayment({
        email: "buyer@example.com",
        amount: 1000,
        reference: "ESC_500",
      })
    ).rejects.toThrow("Paystack API error: 500");
  });

  it("verifies webhook signature using PAYSTACK_SECRET_KEY", async () => {
    const payments = await loadPaymentsModule();
    const body = JSON.stringify({ event: "charge.success", data: { id: 1 } });
    const validSig = crypto
      .createHmac("sha512", "sk_test_123")
      .update(body)
      .digest("hex");

    expect(payments.verifyWebhookSignature(body, validSig)).toBe(true);
    expect(payments.verifyWebhookSignature(body, "bad-signature")).toBe(false);
  });

  it("fails webhook verification when PAYSTACK_SECRET_KEY is missing", async () => {
    vi.resetModules();
    delete process.env.PAYSTACK_SECRET_KEY;
    const payments = await import("./payments");
    const body = JSON.stringify({ event: "charge.success", data: { id: 1 } });
    const signature = crypto.createHmac("sha512", "sk_test_123").update(body).digest("hex");

    expect(payments.verifyWebhookSignature(body, signature)).toBe(false);
  });

  it("re-exports Nigerian bank metadata", async () => {
    const payments = await loadPaymentsModule();
    expect(Array.isArray(payments.NIGERIAN_BANKS)).toBe(true);
    expect(payments.NIGERIAN_BANKS.length).toBeGreaterThan(0);
  });
});
