#!/usr/bin/env node

const BASE_URL = process.env.MOBILE_SMOKE_BASE_URL || "http://localhost:3000";
const SEED_KEY = process.env.TEST_SEED_API_KEY;

if (!SEED_KEY) {
  console.error("[mobile-smoke] TEST_SEED_API_KEY is required.");
  process.exit(1);
}

async function parseJsonSafe(response) {
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/json")) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function request(path, { method = "GET", token, headers = {}, body } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body,
  });

  const payload = await parseJsonSafe(response);
  if (!response.ok) {
    const message = payload?.error || payload?.message || `HTTP ${response.status}`;
    throw new Error(`${method} ${path} failed: ${message}`);
  }

  return payload;
}

async function login(email, password) {
  const payload = await request("/api/mobile/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      deviceName: "mobile-smoke",
      deviceId: `mobile-smoke-${Date.now()}`,
    }),
  });

  return payload.accessToken;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function run() {
  console.log(`[mobile-smoke] base url: ${BASE_URL}`);

  const seeded = await request("/api/test/seed", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-seed-key": SEED_KEY,
    },
    body: JSON.stringify({ scenario: "mobile_smoke" }),
  });

  console.log("[mobile-smoke] seeded scenario", {
    lifecycleEscrowId: seeded.lifecycleEscrow?.id,
    disputeId: seeded.dispute?.id,
  });

  const buyerToken = await login(seeded.buyer.email, seeded.buyer.password);
  const sellerToken = await login(seeded.seller.email, seeded.seller.password);
  assert(Boolean(buyerToken), "Buyer login should return access token");
  assert(Boolean(sellerToken), "Seller login should return access token");

  const buyerEscrows = await request("/api/escrows?limit=20", { token: buyerToken });
  assert(
    buyerEscrows.escrows?.some((item) => item.id === seeded.lifecycleEscrow.id),
    "Buyer escrow list should include lifecycle escrow"
  );

  const lifecycleEscrow = await request(`/api/escrows/${seeded.lifecycleEscrow.id}`, {
    token: buyerToken,
  });
  assert(
    lifecycleEscrow.escrow?.status === "FUNDED",
    `Lifecycle escrow should start FUNDED, got ${lifecycleEscrow.escrow?.status}`
  );

  const delivered = await request(`/api/escrows/${seeded.lifecycleEscrow.id}`, {
    method: "PATCH",
    token: sellerToken,
    headers: { "content-type": "application/json", "idempotency-key": `smoke-deliver-${Date.now()}` },
    body: JSON.stringify({ action: "mark_delivered" }),
  });
  assert(delivered.escrow?.status === "DELIVERED", "Escrow should transition to DELIVERED");

  const completed = await request(`/api/escrows/${seeded.lifecycleEscrow.id}`, {
    method: "PATCH",
    token: buyerToken,
    headers: { "content-type": "application/json", "idempotency-key": `smoke-confirm-${Date.now()}` },
    body: JSON.stringify({ action: "confirm_delivery" }),
  });
  assert(completed.escrow?.status === "COMPLETED", "Escrow should transition to COMPLETED");

  const transactions = await request(`/api/transactions?escrowId=${encodeURIComponent(seeded.lifecycleEscrow.id)}&limit=20`, {
    token: buyerToken,
  });
  assert(Array.isArray(transactions.transactions), "Transactions response should include array");

  const fundingTx = transactions.transactions.find((tx) => tx.type === "FUNDING") || transactions.transactions[0];
  assert(Boolean(fundingTx?.id), "Expected at least one transaction for lifecycle escrow");

  const paymentReceipt = await request(`/api/transactions/${fundingTx.id}/receipt?format=json`, {
    token: buyerToken,
  });
  assert(paymentReceipt?.transactionId === fundingTx.id, "Payment receipt JSON should match transaction id");

  const disputeThread = await request(`/api/disputes/${seeded.dispute.id}/messages`, {
    token: buyerToken,
  });
  assert(disputeThread?.dispute?.id === seeded.dispute.id, "Dispute thread should load");

  const form = new FormData();
  form.append("file", new Blob(["mobile smoke evidence"], { type: "text/plain" }), "mobile-smoke.txt");
  form.append("evidenceType", "SUPPORTING_MEDIA");
  form.append("captureStage", "DISPUTE");
  form.append("description", "Smoke evidence upload from mobile test script");

  const evidenceUpload = await request(`/api/disputes/${seeded.dispute.id}/evidence`, {
    method: "POST",
    token: buyerToken,
    body: form,
  });
  assert(Boolean(evidenceUpload?.evidence?.id), "Evidence upload should return evidence id");

  const disputeReport = await request(`/api/disputes/${seeded.dispute.id}/report?format=json`, {
    token: buyerToken,
  });
  assert(disputeReport?.disputeId === seeded.dispute.id, "Dispute report JSON should match dispute id");

  const evidenceExport = await request(`/api/disputes/${seeded.dispute.id}/evidence/export?format=json`, {
    token: buyerToken,
  });
  assert(evidenceExport?.dispute?.id === seeded.dispute.id, "Evidence export should match dispute id");

  const governanceAttempt = await fetch(
    `${BASE_URL}/api/admin/compliance/report/governance/export?format=json`,
    {
      headers: { authorization: `Bearer ${buyerToken}` },
    }
  );
  assert(
    governanceAttempt.status === 403,
    `Governance export should be role-restricted (expected 403, got ${governanceAttempt.status})`
  );

  console.log("[mobile-smoke] PASS");
  console.log(
    JSON.stringify(
      {
        lifecycleEscrowId: seeded.lifecycleEscrow.id,
        disputeId: seeded.dispute.id,
        transactionReceiptId: fundingTx.id,
        evidenceId: evidenceUpload.evidence.id,
      },
      null,
      2
    )
  );
}

run().catch((error) => {
  console.error("[mobile-smoke] FAIL", error instanceof Error ? error.message : error);
  process.exit(1);
});
