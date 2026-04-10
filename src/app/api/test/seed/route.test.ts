import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { POST } from "./route";

function makeRequest(headers?: Record<string, string>): NextRequest {
  return new Request("http://localhost/api/test/seed", {
    method: "POST",
    headers,
    body: JSON.stringify({ scenario: "buyer_seller" }),
  }) as unknown as NextRequest;
}

describe("POST /api/test/seed guards", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalEnableFlag = process.env.ENABLE_TEST_SEED_ROUTES;
  const originalSeedApiKey = process.env.TEST_SEED_API_KEY;

  beforeEach(() => {
    process.env.NODE_ENV = "test";
    delete process.env.ENABLE_TEST_SEED_ROUTES;
    delete process.env.TEST_SEED_API_KEY;
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.ENABLE_TEST_SEED_ROUTES = originalEnableFlag;
    process.env.TEST_SEED_API_KEY = originalSeedApiKey;
  });

  it("returns 404 in production even when enable flag is set", async () => {
    process.env.NODE_ENV = "production";
    process.env.ENABLE_TEST_SEED_ROUTES = "1";

    const response = await POST(makeRequest());
    expect(response.status).toBe(404);
  });

  it("returns 404 when test seed routes are disabled", async () => {
    process.env.NODE_ENV = "test";
    process.env.ENABLE_TEST_SEED_ROUTES = "0";

    const response = await POST(makeRequest());
    expect(response.status).toBe(404);
  });

  it("returns 401 when API key is configured and header is missing", async () => {
    process.env.NODE_ENV = "test";
    process.env.ENABLE_TEST_SEED_ROUTES = "1";
    process.env.TEST_SEED_API_KEY = "seed-secret";

    const response = await POST(makeRequest());
    expect(response.status).toBe(401);
  });

  it("returns 401 when test routes are enabled but API key is not configured", async () => {
    process.env.NODE_ENV = "test";
    process.env.ENABLE_TEST_SEED_ROUTES = "1";
    delete process.env.TEST_SEED_API_KEY;

    const response = await POST(makeRequest());
    expect(response.status).toBe(401);
  });
});
