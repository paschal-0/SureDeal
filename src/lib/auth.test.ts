import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { UserRole } from "@prisma/client";

const mockedNextAuthConfigStore = vi.hoisted(() => ({
  config: null as unknown,
}));

vi.mock("next-auth", () => ({
  __esModule: true,
  default: vi.fn((config: unknown) => {
    mockedNextAuthConfigStore.config = config;
    return {
      handlers: {},
      signIn: vi.fn(),
      signOut: vi.fn(),
      auth: vi.fn(),
    };
  }),
}));

vi.mock("next-auth/providers/credentials", () => ({
  __esModule: true,
  default: vi.fn((options: unknown) => options),
}));

vi.mock("@auth/prisma-adapter", () => ({
  PrismaAdapter: vi.fn(() => "adapter"),
}));

vi.mock("bcryptjs", () => ({
  __esModule: true,
  default: {
    compare: vi.fn(),
  },
}));

vi.mock("./db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("./rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 9,
    retryAfterMs: 1_000,
    source: "memory",
  })),
}));

vi.mock("./risk-engine", () => ({
  runRiskAssessment: vi.fn(async () => ({
    action: "ALLOW",
    event: "LOGIN_ATTEMPT",
    score: 0,
    summary: "allow",
    actorId: "user_1",
    subjectUserId: "user_1",
    ipAddress: "127.0.0.1",
    evaluatedAt: new Date().toISOString(),
    triggeredRules: [],
  })),
}));

type AuthConfig = {
  providers: Array<{ authorize: (credentials: unknown, req?: Request) => Promise<unknown> }>;
  callbacks: {
    jwt: (params: { token: Record<string, unknown>; user?: Record<string, unknown> }) => Promise<Record<string, unknown>>;
    session: (params: {
      session: { user?: Record<string, unknown> };
      token: Record<string, unknown>;
    }) => Promise<{ user?: Record<string, unknown> }>;
  };
};

let bcryptModule: typeof import("bcryptjs");
let dbModule: typeof import("./db");
let rateLimitModule: typeof import("./rate-limit");
let riskModule: typeof import("./risk-engine");

function getAuthConfig(): AuthConfig {
  if (!mockedNextAuthConfigStore.config) {
    throw new Error("NextAuth config was not captured.");
  }
  return mockedNextAuthConfigStore.config as AuthConfig;
}

describe("auth configuration", () => {
  const originalEnforceEmail = process.env.ENFORCE_EMAIL_VERIFICATION;

  beforeAll(async () => {
    await import("./auth");
    bcryptModule = await import("bcryptjs");
    dbModule = await import("./db");
    rateLimitModule = await import("./rate-limit");
    riskModule = await import("./risk-engine");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ENFORCE_EMAIL_VERIFICATION;

    const mockedConsumeRateLimit = vi.mocked(rateLimitModule.consumeRateLimit);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 9,
      retryAfterMs: 1_000,
      source: "memory",
    } as never);
    vi.mocked(riskModule.runRiskAssessment).mockResolvedValue({
      action: "ALLOW",
      event: "LOGIN_ATTEMPT",
      score: 0,
      summary: "allow",
      actorId: "user_1",
      subjectUserId: "user_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [],
    } as never);
    vi.mocked(dbModule.db.user.update).mockResolvedValue({} as never);
  });

  afterEach(() => {
    process.env.ENFORCE_EMAIL_VERIFICATION = originalEnforceEmail;
  });

  it("rejects login when credentials are missing", async () => {
    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize({}, new Request("http://localhost"));

    expect(result).toBeNull();
    expect(rateLimitModule.consumeRateLimit).not.toHaveBeenCalled();
  });

  it("rejects login when rate limit is exceeded", async () => {
    const mockedConsumeRateLimit = vi.mocked(rateLimitModule.consumeRateLimit);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 10_000,
      source: "memory",
    } as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "USER@EXAMPLE.COM ", password: "StrongPass1" },
      new Request("http://localhost", {
        headers: { "x-forwarded-for": "203.0.113.10, 127.0.0.1" },
      })
    );

    expect(result).toBeNull();
    expect(rateLimitModule.consumeRateLimit).toHaveBeenCalledWith({
      key: "login:user@example.com:203.0.113.10",
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    expect(dbModule.db.user.findUnique).not.toHaveBeenCalled();
  });

  it("rejects login when user does not exist", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue(null as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "user@example.com", password: "StrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
  });

  it("rejects login for unverified email when enforcement is enabled", async () => {
    process.env.ENFORCE_EMAIL_VERIFICATION = "1";
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
      password: "hashed",
      emailVerified: null,
      accountState: "ACTIVE",
    } as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "user@example.com", password: "StrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
    expect(bcryptModule.default.compare).not.toHaveBeenCalled();
  });

  it("rejects admin login when email is not verified even if global enforcement is disabled", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "admin_1",
      email: "admin@example.com",
      password: "hashed",
      role: "SUPER_ADMIN",
      emailVerified: null,
      accountState: "ACTIVE",
    } as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "admin@example.com", password: "StrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
    expect(bcryptModule.default.compare).not.toHaveBeenCalled();
  });

  it("rejects login when password comparison fails", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
      name: "User One",
      image: null,
      role: "BUYER",
      password: "hashed",
      emailVerified: new Date(),
      accountState: "ACTIVE",
    } as never);
    vi.mocked(bcryptModule.default.compare).mockResolvedValue(false as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "user@example.com", password: "WrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
  });

  it("returns sanitized user payload for valid credentials", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
      name: "User One",
      image: "https://example.com/avatar.png",
      role: "SELLER",
      password: "hashed",
      emailVerified: new Date(),
      accountState: "ACTIVE",
    } as never);
    vi.mocked(bcryptModule.default.compare).mockResolvedValue(true as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = (await authorize(
      { email: "USER@EXAMPLE.COM", password: "StrongPass1" },
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.44" },
      })
    )) as Record<string, unknown>;

    expect(result).toEqual({
      id: "user_1",
      email: "user@example.com",
      name: "User One",
      image: "https://example.com/avatar.png",
      role: "SELLER",
    });
    expect(dbModule.db.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: "user@example.com" },
      })
    );
    expect(dbModule.db.user.update).toHaveBeenCalledTimes(1);
  });

  it("rejects login for suspended accounts", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
      name: "User One",
      role: "SELLER",
      password: "hashed",
      emailVerified: new Date(),
      accountState: "SUSPENDED",
    } as never);
    vi.mocked(bcryptModule.default.compare).mockResolvedValue(true as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "user@example.com", password: "StrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
    expect(dbModule.db.user.update).not.toHaveBeenCalled();
  });

  it("rejects login when risk engine requires step-up", async () => {
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
      name: "User One",
      role: "BUYER",
      password: "hashed",
      emailVerified: new Date(),
      accountState: "ACTIVE",
    } as never);
    vi.mocked(bcryptModule.default.compare).mockResolvedValue(true as never);
    vi.mocked(riskModule.runRiskAssessment).mockResolvedValue({
      action: "REQUIRE_STEP_UP",
      event: "LOGIN_ATTEMPT",
      score: 45,
      summary: "step-up",
      actorId: "user_1",
      subjectUserId: "user_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [{ ruleId: "device.new_fingerprint", points: 8, reason: "new device" }],
    } as never);

    const authorize = getAuthConfig().providers[0].authorize;
    const result = await authorize(
      { email: "user@example.com", password: "StrongPass1" },
      new Request("http://localhost")
    );

    expect(result).toBeNull();
    expect(dbModule.db.user.update).not.toHaveBeenCalled();
  });

  it("maps jwt and session callbacks with role guard", async () => {
    const callbacks = getAuthConfig().callbacks;
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      role: UserRole.ADMIN,
      accountState: "ACTIVE",
      emailVerified: new Date(),
    } as never);

    const token = await callbacks.jwt({
      token: {},
      user: { id: "user_1", role: UserRole.ADMIN },
    });

    expect(token.id).toBe("user_1");
    expect(token.role).toBe(UserRole.ADMIN);

    const session = await callbacks.session({
      session: { user: {} },
      token: { id: "user_1", role: "NOT_A_ROLE" },
    });

    expect(session.user?.id).toBe("user_1");
    expect(session.user?.role).toBeUndefined();
  });

  it("marks token as blocked when current account is suspended", async () => {
    const callbacks = getAuthConfig().callbacks;
    vi.mocked(dbModule.db.user.findUnique).mockResolvedValue({
      id: "user_1",
      role: UserRole.SELLER,
      accountState: "SUSPENDED",
      emailVerified: new Date(),
    } as never);

    const token = await callbacks.jwt({
      token: { id: "user_1", role: UserRole.SELLER },
    });
    const session = await callbacks.session({
      session: { user: { id: "user_1", role: UserRole.SELLER } },
      token,
    });

    expect(token.blocked).toBe(true);
    expect(token.blockedReason).toBe("ACCOUNT_INACTIVE");
    expect(session.user?.id).toBe("");
    expect(session.user?.role).toBeUndefined();
  });
});
