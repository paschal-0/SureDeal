import { generateReference } from "./utils";

export interface KycSessionInput {
  userId: string;
  email: string;
  fullName?: string | null;
  bvn: string;
  documentType: "NIN" | "PASSPORT" | "DRIVERS_LICENSE" | "VOTER_ID";
}

export interface KycSessionResult {
  provider: string;
  sessionId: string;
  iframeUrl: string;
  expiresAt?: string;
  reference?: string;
  raw?: Record<string, unknown>;
}

function buildMockIframeHtml(params: { sessionId: string; email: string }) {
  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>SureDeal Mock KYC</title>
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 24px; color: #111827; background: #f9fafb; }
      .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 18px; max-width: 620px; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 14px; line-height: 1.45; margin: 6px 0; }
      code { background: #f3f4f6; border-radius: 6px; padding: 2px 6px; }
      .ok { color: #065f46; font-weight: 600; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>SureDeal Verification (Mock Provider)</h1>
      <p>This is an in-app embedded verification session.</p>
      <p>Session: <code>${params.sessionId}</code></p>
      <p>User: <code>${params.email}</code></p>
      <p class="ok">Document + BVN + liveness capture UI would render here in production provider SDK.</p>
    </div>
  </body>
</html>
`.trim();
}

function toDataUri(html: string) {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function normalizeSessionResponse(
  provider: string,
  payload: Record<string, unknown>
): KycSessionResult {
  const sessionIdCandidates = [
    payload.sessionId,
    payload.session_id,
    payload.id,
    payload.reference,
  ];
  const iframeCandidates = [
    payload.iframeUrl,
    payload.iframe_url,
    payload.url,
    payload.redirectUrl,
    payload.redirect_url,
  ];

  const sessionId = sessionIdCandidates.find(
    (value) => typeof value === "string" && value.trim().length > 0
  ) as string | undefined;
  const iframeUrl = iframeCandidates.find(
    (value) => typeof value === "string" && value.trim().length > 0
  ) as string | undefined;

  if (!sessionId || !iframeUrl) {
    throw new Error("KYC provider response missing sessionId or iframeUrl.");
  }

  const expiresAt =
    typeof payload.expiresAt === "string"
      ? payload.expiresAt
      : typeof payload.expires_at === "string"
        ? payload.expires_at
        : undefined;

  return {
    provider,
    sessionId,
    iframeUrl,
    expiresAt,
    reference:
      typeof payload.reference === "string" ? payload.reference : undefined,
    raw: payload,
  };
}

export async function createKycVerificationSession(
  input: KycSessionInput
): Promise<KycSessionResult> {
  const provider = (process.env.KYC_PROVIDER || "mock").trim().toLowerCase();

  if (provider === "mock") {
    const sessionId = generateReference("KYC");
    return {
      provider: "mock",
      sessionId,
      iframeUrl: toDataUri(
        buildMockIframeHtml({ sessionId, email: input.email.toLowerCase() })
      ),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      reference: generateReference("KYCREF"),
      raw: {
        sessionId,
        mode: "mock",
      },
    };
  }

  const endpoint =
    process.env.KYC_PROVIDER_SESSION_ENDPOINT ||
    process.env.KYC_DOJAH_SESSION_ENDPOINT;

  if (!endpoint) {
    throw new Error("KYC provider endpoint is not configured.");
  }

  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  const headerJson =
    process.env.KYC_PROVIDER_SESSION_HEADERS_JSON ||
    process.env.KYC_DOJAH_HEADERS_JSON;
  if (headerJson) {
    try {
      const parsed = JSON.parse(headerJson) as Record<string, string>;
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "string" && value.length > 0) headers[key] = value;
      }
    } catch {
      throw new Error("Invalid KYC provider headers JSON configuration.");
    }
  }

  const callbackUrl =
    process.env.KYC_WEBHOOK_CALLBACK_URL ||
    `${process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || ""}/api/webhooks/kyc`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      userId: input.userId,
      email: input.email.toLowerCase(),
      fullName: input.fullName || undefined,
      bvn: input.bvn,
      documentType: input.documentType,
      checks: ["document", "bvn", "liveness"],
      callbackUrl: callbackUrl || undefined,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`KYC provider session creation failed: ${response.status} ${detail}`);
  }

  const payload = (await response.json()) as Record<string, unknown>;
  return normalizeSessionResponse(provider, payload);
}
