import { NextResponse } from "next/server";

export function toJsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => toJsonSafe(entry));
  }

  if (value && typeof value === "object") {
    const normalized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      normalized[key] = toJsonSafe(entry);
    }
    return normalized;
  }

  return value;
}

export function jsonSafe(data: unknown, init?: ResponseInit) {
  return NextResponse.json(toJsonSafe(data), init);
}
