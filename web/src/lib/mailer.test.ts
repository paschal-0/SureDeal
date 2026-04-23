import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";
import { sendEmail } from "./mailer";

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("sendEmail", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.RESEND_FROM_EMAIL;
  const originalFetch = global.fetch;
  const mockedLogger = vi.mocked(logger, true);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
  });

  afterEach(() => {
    process.env.RESEND_API_KEY = originalApiKey;
    process.env.RESEND_FROM_EMAIL = originalFrom;
    global.fetch = originalFetch;
  });

  it("skips dispatch when API key is missing", async () => {
    await sendEmail({
      to: "buyer@example.com",
      subject: "Verification",
      text: "Hello there",
    });

    expect(mockedLogger.info).toHaveBeenCalledWith(
      "Email dispatch skipped (RESEND_API_KEY not configured)",
      expect.objectContaining({
        to: "buyer@example.com",
        subject: "Verification",
      })
    );
  });

  it("dispatches email via resend with default from address", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
    })) as unknown as typeof fetch;

    await sendEmail({
      to: "buyer@example.com",
      subject: "Verification",
      html: "<p>Hello</p>",
      text: "Hello",
    });

    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_test_123",
        }),
      })
    );
  });

  it("uses configured from email and surfaces provider errors", async () => {
    process.env.RESEND_API_KEY = "re_test_123";
    process.env.RESEND_FROM_EMAIL = "SureDeal <noreply@suredeal.test>";
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      text: async () => "rate limited",
    })) as unknown as typeof fetch;

    await expect(
      sendEmail({
        to: "buyer@example.com",
        subject: "Verification",
        text: "Hello",
      })
    ).rejects.toThrow("Resend API error: 429 rate limited");

    const [, init] = vi.mocked(global.fetch).mock.calls[0]!;
    const payload = JSON.parse((init as RequestInit).body as string) as {
      from: string;
    };
    expect(payload.from).toBe("SureDeal <noreply@suredeal.test>");
  });
});
