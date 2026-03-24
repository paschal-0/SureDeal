import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { GET } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    $queryRaw: vi.fn(),
  },
}));

describe("GET /api/health", () => {
  const mockedDb = vi.mocked(db, true);

  it("returns 200 when core checks are healthy", async () => {
    process.env.NEXTAUTH_SECRET = "test-secret";
    process.env.PAYSTACK_SECRET_KEY = "sk_test_123";
    mockedDb.$queryRaw.mockResolvedValueOnce([1] as never);

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.status).toBe("ok");
    expect(payload.checks.database).toBe("up");
  });

  it("returns 503 when database check fails", async () => {
    process.env.NEXTAUTH_SECRET = "test-secret";
    process.env.PAYSTACK_SECRET_KEY = "sk_test_123";
    mockedDb.$queryRaw.mockRejectedValueOnce(new Error("db down"));

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.status).toBe("degraded");
    expect(payload.checks.database).toBe("down");
  });
});
