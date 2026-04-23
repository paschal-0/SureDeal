import { logger } from "./logger";

interface SendSmsParams {
  to: string;
  message: string;
}

export async function sendSms(params: SendSmsParams) {
  const apiKey = process.env.TERMII_API_KEY;
  const senderId = process.env.TERMII_SENDER_ID || "SureDeal";

  if (!apiKey) {
    logger.info("SMS dispatch skipped (TERMII_API_KEY not configured)", {
      to: params.to,
      previewText: params.message.slice(0, 120),
    });
    return;
  }

  const response = await fetch("https://api.ng.termii.com/api/sms/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      api_key: apiKey,
      to: params.to,
      from: senderId,
      sms: params.message,
      type: "plain",
      channel: "generic",
    }),
  });

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(`Termii API error: ${response.status} ${payload}`);
  }
}

