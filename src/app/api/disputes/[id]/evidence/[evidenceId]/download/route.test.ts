import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isLocalEvidenceUrl, resolveLocalEvidencePath } from "@/lib/evidence-storage";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    evidence: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/evidence-storage", () => ({
  isLocalEvidenceUrl: vi.fn(),
  resolveLocalEvidencePath: vi.fn(),
}));

vi.mock("fs/promises", () => ({
  default: {
    readFile: vi.fn(),
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest() {
  return new Request("http://localhost/api/disputes/dsp_1/evidence/ev_1/download", {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("download evidence route", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedIsLocalEvidenceUrl = vi.mocked(isLocalEvidenceUrl);
  const mockedResolveLocalEvidencePath = vi.mocked(resolveLocalEvidencePath);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated user", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1", evidenceId: "ev_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("redirects for external evidence URL", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.evidence.findUnique.mockResolvedValue({
      id: "ev_1",
      disputeId: "dsp_1",
      fileUrl: "https://cdn.example.com/proof.pdf",
      dispute: { escrow: { buyerId: "buyer_1", sellerId: "seller_1" } },
    } as never);
    mockedIsLocalEvidenceUrl.mockReturnValue(false);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1", evidenceId: "ev_1" }),
    });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://cdn.example.com/proof.pdf");
  });

  it("returns file for local evidence URL", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.evidence.findUnique.mockResolvedValue({
      id: "ev_1",
      disputeId: "dsp_1",
      fileUrl: "local://dsp_1/proof.txt",
      fileName: "proof.txt",
      fileType: "text/plain",
      dispute: { escrow: { buyerId: "buyer_1", sellerId: "seller_1" } },
    } as never);
    mockedIsLocalEvidenceUrl.mockReturnValue(true);
    mockedResolveLocalEvidencePath.mockReturnValue("C:\\tmp\\proof.txt");

    const { default: fs } = await import("fs/promises");
    vi.mocked(fs.readFile).mockResolvedValue(Buffer.from("proof"));

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1", evidenceId: "ev_1" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(response.headers.get("content-disposition")).toContain("proof.txt");
  });
});
