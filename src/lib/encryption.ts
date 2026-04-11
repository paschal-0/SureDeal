import crypto from "crypto";
import { logger } from "./logger";

const PREFIX = "enc:v1";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
let warnedAboutFallback = false;

function deriveFallbackKey() {
  return crypto
    .createHash("sha256")
    .update("suredeal-dev-fallback-key")
    .digest();
}

function parseKey(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const base64Candidate = (() => {
    try {
      const decoded = Buffer.from(trimmed, "base64");
      const normalized = decoded.toString("base64").replace(/=+$/g, "");
      const inputNormalized = trimmed.replace(/=+$/g, "");
      if (normalized === inputNormalized && decoded.length === 32) {
        return decoded;
      }
    } catch {
      // Continue.
    }
    return null;
  })();
  if (base64Candidate) return base64Candidate;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }

  if (trimmed.length === 32) {
    return Buffer.from(trimmed, "utf8");
  }

  return null;
}

function getKey() {
  const parsed = parseKey(process.env.DATA_ENCRYPTION_KEY || "");
  if (parsed) return parsed;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DATA_ENCRYPTION_KEY is missing or invalid. Provide a 32-byte key (base64/hex/plain)."
    );
  }

  if (!warnedAboutFallback) {
    warnedAboutFallback = true;
    logger.warn("Using non-production fallback encryption key");
  }
  return deriveFallbackKey();
}

export function isEncryptedValue(value: string | null | undefined) {
  return Boolean(value && value.startsWith(`${PREFIX}:`));
}

export function encryptString(value: string) {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString(
    "base64"
  )}`;
}

export function decryptString(value: string) {
  if (!isEncryptedValue(value)) return value;

  const parts = value.split(":");
  if (parts.length !== 5) {
    throw new Error("Encrypted value format is invalid.");
  }

  const iv = Buffer.from(parts[2], "base64");
  const authTag = Buffer.from(parts[3], "base64");
  const encrypted = Buffer.from(parts[4], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString("utf8");
}

export function encryptNullable(value?: string | null) {
  if (typeof value !== "string" || value.length === 0) return value ?? null;
  return encryptString(value);
}

export function decryptNullable(value?: string | null) {
  if (typeof value !== "string" || value.length === 0) return value ?? null;
  try {
    return decryptString(value);
  } catch (error) {
    logger.error("Failed to decrypt field value", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return null;
  }
}

