import type { APIRequestContext } from "@playwright/test";

export async function seedScenario(
  request: APIRequestContext,
  scenario: "buyer_seller" | "admin_dispute"
) {
  const response = await request.post("/api/test/seed", {
    data: { scenario },
  });

  if (!response.ok()) {
    const text = await response.text();
    console.warn(
      `[e2e] Seed scenario '${scenario}' failed with status ${response.status()}: ${text}`
    );
    return null;
  }

  return response.json();
}
