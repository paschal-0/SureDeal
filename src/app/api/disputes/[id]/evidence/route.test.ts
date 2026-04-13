import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { processDisputeVisionAnalyses, queueEvidenceVisionAnalysis } from "@/lib/vision";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    dispute: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    evidence: {
      count: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
    disputeEvent: {
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/evidence-storage", () => ({
  uploadEvidenceFile: vi.fn(),
}));

vi.mock("@/lib/vision", () => ({
  queueEvidenceVisionAnalysis: vi.fn(),
  processDisputeVisionAnalyses: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makePostRequest(
  formData?: FormData,
  url = "http://localhost/api/disputes/dsp_1/evidence"
) {
  return new Request(url, {
    method: "POST",
    body: formData,
  }) as unknown as NextRequest;
}

function makeGetRequest(url = "http://localhost/api/disputes/dsp_1/evidence") {
  return new Request(url, {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("dispute evidence route", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedUploadEvidenceFile = vi.mocked(uploadEvidenceFile);
  const mockedQueueEvidenceVisionAnalysis = vi.mocked(queueEvidenceVisionAnalysis);
  const mockedProcessDisputeVisionAnalyses = vi.mocked(processDisputeVisionAnalyses);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated upload", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("uploads evidence for dispute participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);

    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "OPEN",
      reason: "NON_DELIVERY",
      metadata: null,
      lastPartyResponseAt: null,
      lastAdminResponseAt: null,
      escrow: { buyerId: "buyer_1", sellerId: "seller_1" },
    } as never);
    mockedDb.evidence.count.mockResolvedValue(0 as never);
    mockedUploadEvidenceFile.mockResolvedValue({
      fileUrl: "local://dsp_1/file.txt",
      storageProvider: "local",
    } as never);
    mockedDb.evidence.create.mockResolvedValue({
      id: "ev_1",
      disputeId: "dsp_1",
      fileUrl: "local://dsp_1/file.txt",
      fileName: "proof.txt",
      fileType: "text/plain",
      evidenceType: "ORDER_PROOF",
      uploadedBy: { id: "buyer_1", name: "Buyer", email: "buyer@example.com" },
    } as never);
    mockedDb.evidence.findMany.mockResolvedValue([
      { evidenceType: "ORDER_PROOF", fileType: "text/plain" },
    ] as never);
    mockedDb.dispute.update.mockResolvedValue({ id: "dsp_1" } as never);
    mockedDb.disputeEvent.create.mockResolvedValue({ id: "evt_1" } as never);
    mockedQueueEvidenceVisionAnalysis.mockResolvedValue(undefined);
    mockedProcessDisputeVisionAnalyses.mockResolvedValue({
      checked: 1,
      completed: 1,
      failed: 0,
      touchedDisputes: 1,
    } as never);

    const formData = new FormData();
    formData.append("file", new File(["proof"], "proof.txt", { type: "text/plain" }));
    formData.append("evidenceType", "ORDER_PROOF");

    const response = await POST(makePostRequest(formData), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(mockedUploadEvidenceFile).toHaveBeenCalled();
    expect(mockedQueueEvidenceVisionAnalysis).toHaveBeenCalledWith({
      evidenceId: "ev_1",
      disputeId: "dsp_1",
    });
    expect(payload.evidence.downloadUrl).toBe(
      "/api/disputes/dsp_1/evidence/ev_1/download"
    );
  });

  it("returns evidence list with download URLs for authorized user", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "seller_1", role: "SELLER" },
    } as never);

    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrow: { buyerId: "buyer_1", sellerId: "seller_1" },
      evidence: [
        {
          id: "ev_1",
          fileName: "proof.pdf",
          fileType: "application/pdf",
          evidenceType: "ORDER_PROOF",
        },
      ],
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.evidence[0].downloadUrl).toBe(
      "/api/disputes/dsp_1/evidence/ev_1/download"
    );
  });
});
