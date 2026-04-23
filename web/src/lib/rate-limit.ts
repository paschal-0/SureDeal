interface RateLimitOptions {
  key: string;
  limit: number;
  windowMs: number;
}

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  source: "redis" | "memory";
}

const rateLimitStore = new Map<string, RateLimitRecord>();

const REDIS_REST_URL =
  process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_REST_URL || "";
const REDIS_REST_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_REST_TOKEN || "";

function cleanupExpired(now: number) {
  for (const [key, record] of rateLimitStore.entries()) {
    if (record.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }
}

function consumeRateLimitInMemory(options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  cleanupExpired(now);

  const existing = rateLimitStore.get(options.key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(options.key, {
      count: 1,
      resetAt: now + options.windowMs,
    });
    return {
      allowed: true,
      remaining: options.limit - 1,
      retryAfterMs: options.windowMs,
      source: "memory",
    };
  }

  if (existing.count >= options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(existing.resetAt - now, 0),
      source: "memory",
    };
  }

  existing.count += 1;
  rateLimitStore.set(options.key, existing);

  return {
    allowed: true,
    remaining: Math.max(options.limit - existing.count, 0),
    retryAfterMs: Math.max(existing.resetAt - now, 0),
    source: "memory",
  };
}

function redisIsConfigured() {
  return REDIS_REST_URL.length > 0 && REDIS_REST_TOKEN.length > 0;
}

async function runRedisCommand(command: Array<string | number>) {
  const response = await fetch(REDIS_REST_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REDIS_REST_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });

  if (!response.ok) {
    throw new Error(`Rate-limit Redis command failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    result?: unknown;
    error?: string;
  };

  if (payload.error) {
    throw new Error(payload.error);
  }

  return payload.result;
}

async function consumeRateLimitInRedis(
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const key = `ratelimit:${options.key}`;
  const incrementedRaw = await runRedisCommand(["INCR", key]);
  const incremented = Number(incrementedRaw);

  if (!Number.isFinite(incremented) || incremented <= 0) {
    throw new Error("Invalid increment response from Redis.");
  }

  if (incremented === 1) {
    await runRedisCommand(["PEXPIRE", key, options.windowMs]);
  }

  const ttlRaw = await runRedisCommand(["PTTL", key]);
  const ttl = Number(ttlRaw);
  const retryAfterMs =
    Number.isFinite(ttl) && ttl > 0 ? ttl : Math.max(options.windowMs, 0);

  if (incremented > options.limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs,
      source: "redis",
    };
  }

  return {
    allowed: true,
    remaining: Math.max(options.limit - incremented, 0),
    retryAfterMs,
    source: "redis",
  };
}

export async function consumeRateLimit(
  options: RateLimitOptions
): Promise<RateLimitResult> {
  if (!redisIsConfigured()) {
    return consumeRateLimitInMemory(options);
  }

  try {
    return await consumeRateLimitInRedis(options);
  } catch {
    // Fail-open to local memory limiter to preserve UX during Redis outages.
    return consumeRateLimitInMemory(options);
  }
}

export function getRequestIp(headers: Headers) {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || "unknown";
  }

  return headers.get("x-real-ip") || "unknown";
}
