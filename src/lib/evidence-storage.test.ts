import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs/promises";
import {
  isLocalEvidenceUrl,
  resolveLocalEvidencePath,
  uploadEvidenceFile,
} from "./evidence-storage";

vi.mock("fs/promises", () => {
  const mkdir = vi.fn();
  const writeFile = vi.fn();
  return {
    __esModule: true,
    default: {
      mkdir,
      writeFile,
    },
    mkdir,
    writeFile,
  };
});

describe("evidence storage", () => {
  const mockedFs = vi.mocked(fs, true);
  const originalStorageMode = process.env.EVIDENCE_STORAGE_MODE;
  const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const originalCloudApiKey = process.env.CLOUDINARY_API_KEY;
  const originalCloudApiSecret = process.env.CLOUDINARY_API_SECRET;
  const originalCloudFolder = process.env.CLOUDINARY_EVIDENCE_FOLDER;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.EVIDENCE_STORAGE_MODE;
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
    delete process.env.CLOUDINARY_EVIDENCE_FOLDER;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.EVIDENCE_STORAGE_MODE = originalStorageMode;
    process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    process.env.CLOUDINARY_API_KEY = originalCloudApiKey;
    process.env.CLOUDINARY_API_SECRET = originalCloudApiSecret;
    process.env.CLOUDINARY_EVIDENCE_FOLDER = originalCloudFolder;
    global.fetch = originalFetch;
  });

  it("detects and resolves valid local evidence URLs", () => {
    const fileUrl = "local://dispute_1/file.pdf";
    expect(isLocalEvidenceUrl(fileUrl)).toBe(true);
    const resolved = resolveLocalEvidencePath(fileUrl);

    expect(resolved).toContain(path.join("storage", "evidence", "dispute_1", "file.pdf"));
  });

  it("rejects invalid local evidence URLs", () => {
    expect(() => resolveLocalEvidencePath("https://example.com/file.pdf")).toThrow(
      "Not a local evidence URL."
    );
    expect(() => resolveLocalEvidencePath("local://../secret.txt")).toThrow(
      "Invalid local evidence path."
    );
  });

  it("uploads evidence to local storage by default", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);

    const result = await uploadEvidenceFile({
      buffer: Buffer.from("hello"),
      disputeId: "dsp/1",
      userId: "user_1",
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
    });

    expect(result.storageProvider).toBe("local");
    expect(result.fileUrl).toMatch(/^local:\/\/dsp_1\/1700000000000-[a-f0-9]{16}\.pdf$/);
    expect(mockedFs.mkdir).toHaveBeenCalledTimes(1);
    expect(mockedFs.writeFile).toHaveBeenCalledTimes(1);
  });

  it("fails cloudinary upload when configuration is incomplete", async () => {
    process.env.EVIDENCE_STORAGE_MODE = "cloudinary";
    process.env.CLOUDINARY_CLOUD_NAME = "suredeal-test";

    await expect(
      uploadEvidenceFile({
        buffer: Buffer.from("hello"),
        disputeId: "dsp_1",
        userId: "user_1",
        originalName: "proof.png",
        mimeType: "image/png",
      })
    ).rejects.toThrow("Cloudinary configuration is incomplete.");
  });

  it("uploads to cloudinary when configured", async () => {
    process.env.EVIDENCE_STORAGE_MODE = "cloudinary";
    process.env.CLOUDINARY_CLOUD_NAME = "suredeal-test";
    process.env.CLOUDINARY_API_KEY = "api-key";
    process.env.CLOUDINARY_API_SECRET = "api-secret";
    process.env.CLOUDINARY_EVIDENCE_FOLDER = "suredeal/evidence-test";

    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ secure_url: "https://cdn.example.com/evidence.png" }),
    })) as unknown as typeof fetch;

    const result = await uploadEvidenceFile({
      buffer: Buffer.from("hello"),
      disputeId: "dsp_1",
      userId: "user_1",
      originalName: "proof.png",
      mimeType: "image/png",
    });

    expect(result).toEqual({
      fileUrl: "https://cdn.example.com/evidence.png",
      storageProvider: "cloudinary",
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("throws when cloudinary request fails", async () => {
    process.env.EVIDENCE_STORAGE_MODE = "cloudinary";
    process.env.CLOUDINARY_CLOUD_NAME = "suredeal-test";
    process.env.CLOUDINARY_API_KEY = "api-key";
    process.env.CLOUDINARY_API_SECRET = "api-secret";

    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => "boom",
    })) as unknown as typeof fetch;

    await expect(
      uploadEvidenceFile({
        buffer: Buffer.from("hello"),
        disputeId: "dsp_1",
        userId: "user_1",
        originalName: "proof.png",
        mimeType: "image/png",
      })
    ).rejects.toThrow("Cloudinary upload failed: 500 boom");
  });

  it("throws when cloudinary response misses secure_url", async () => {
    process.env.EVIDENCE_STORAGE_MODE = "cloudinary";
    process.env.CLOUDINARY_CLOUD_NAME = "suredeal-test";
    process.env.CLOUDINARY_API_KEY = "api-key";
    process.env.CLOUDINARY_API_SECRET = "api-secret";

    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({}),
    })) as unknown as typeof fetch;

    await expect(
      uploadEvidenceFile({
        buffer: Buffer.from("hello"),
        disputeId: "dsp_1",
        userId: "user_1",
        originalName: "proof.png",
        mimeType: "image/png",
      })
    ).rejects.toThrow("Cloudinary upload response missing secure_url.");
  });
});
