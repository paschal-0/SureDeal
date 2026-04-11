import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  decryptNullable,
  decryptString,
  encryptNullable,
  encryptString,
  isEncryptedValue,
} from "./encryption";

describe("encryption", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalKey = process.env.DATA_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.DATA_ENCRYPTION_KEY = "12345678901234567890123456789012";
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.DATA_ENCRYPTION_KEY = originalKey;
  });

  it("encrypts and decrypts values with AES-256", () => {
    const source = "01234567890";
    const encrypted = encryptString(source);
    expect(encrypted).not.toBe(source);
    expect(isEncryptedValue(encrypted)).toBe(true);
    expect(decryptString(encrypted)).toBe(source);
  });

  it("keeps plaintext compatibility for legacy values", () => {
    expect(decryptString("legacy-plaintext")).toBe("legacy-plaintext");
  });

  it("supports nullable wrappers", () => {
    const encrypted = encryptNullable("Jane Doe");
    expect(typeof encrypted).toBe("string");
    expect(decryptNullable(encrypted)).toBe("Jane Doe");
    expect(decryptNullable(null)).toBeNull();
  });
});

