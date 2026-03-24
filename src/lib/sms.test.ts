import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendSms } from "./sms";

describe("sendSms", () => {
  const originalApiKey = process.env.TERMII_API_KEY;
  const originalSender = process.env.TERMII_SENDER_ID;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env.TERMII_API_KEY = originalApiKey;
    process.env.TERMII_SENDER_ID = originalSender;
  });

  it("skips dispatch when TERMII_API_KEY is missing", async () => {
    delete process.env.TERMII_API_KEY;
    const fetchSpy = vi.spyOn(global, "fetch");

    await sendSms({
      to: "2348012345678",
      message: "Test message",
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("dispatches SMS when TERMII_API_KEY is configured", async () => {
    process.env.TERMII_API_KEY = "termii_test_key";
    process.env.TERMII_SENDER_ID = "SureDeal";
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }));

    await sendSms({
      to: "2348012345678",
      message: "Test message",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("throws on provider errors", async () => {
    process.env.TERMII_API_KEY = "termii_test_key";
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response("bad request", { status: 400 }));

    await expect(
      sendSms({
        to: "2348012345678",
        message: "Test message",
      })
    ).rejects.toThrow("Termii API error");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

