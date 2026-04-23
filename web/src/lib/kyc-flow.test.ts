import crypto from "crypto";
import { afterEach, describe, expect, it } from "vitest";
import { verifyKycWebhookSignature } from "./kyc-flow";

const originalSecret = process.env.KYC_WEBHOOK_SECRET;
const originalInsecure = process.env.ALLOW_INSECURE_KYC_WEBHOOKS;
const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  process.env.KYC_WEBHOOK_SECRET = originalSecret;
  process.env.ALLOW_INSECURE_KYC_WEBHOOKS = originalInsecure;
  process.env.NODE_ENV = originalNodeEnv;
});

describe("verifyKycWebhookSignature", () => {
  const body = JSON.stringify({ sessionId: "KYC-1", status: "verified" });

  it("fails closed when secret is missing by default", () => {
    delete process.env.KYC_WEBHOOK_SECRET;
    delete process.env.ALLOW_INSECURE_KYC_WEBHOOKS;
    process.env.NODE_ENV = "production";

    expect(verifyKycWebhookSignature(body, null)).toBe(false);
    expect(verifyKycWebhookSignature(body, "abcd")).toBe(false);
  });

  it("supports sha256-prefixed signatures", () => {
    process.env.KYC_WEBHOOK_SECRET = "kyc-secret";
    const digest = crypto.createHmac("sha256", "kyc-secret").update(body).digest("hex");

    expect(verifyKycWebhookSignature(body, `sha256=${digest}`)).toBe(true);
    expect(verifyKycWebhookSignature(body, digest)).toBe(true);
    expect(verifyKycWebhookSignature(body, "sha256=bad")).toBe(false);
  });

  it("allows insecure mode only outside production", () => {
    delete process.env.KYC_WEBHOOK_SECRET;
    process.env.ALLOW_INSECURE_KYC_WEBHOOKS = "1";
    process.env.NODE_ENV = "development";
    expect(verifyKycWebhookSignature(body, null)).toBe(true);

    process.env.NODE_ENV = "production";
    expect(verifyKycWebhookSignature(body, null)).toBe(false);
  });
});
