import { logger } from "./logger";

export async function sendEmail(params: {
  to: string;
  subject: string;
  html?: string;
  text: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "SureDeal <onboarding@resend.dev>";

  if (!apiKey) {
    logger.info("Email dispatch skipped (RESEND_API_KEY not configured)", {
      to: params.to,
      subject: params.subject,
      previewText: params.text.slice(0, 160),
    });
    return false;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(`Resend API error: ${response.status} ${payload}`);
  }

  return true;
}
