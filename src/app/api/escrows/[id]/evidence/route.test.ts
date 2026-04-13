import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { processPendingVisionAnalyses, requeueEscrowVisionAnalyses } from "@/lib/vision";
import { GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
    escrowEvidence: {
      count: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/evidence-storage", () => ({
  uploadEvidenceFile: vi.fn(),
}));

vi.mock("@/lib/vision", () => ({
  requeueEscrowVisionAnalyses: vi.fn(),
  processPendingVisionAnalyses: vi.fn(),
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
  url = "http://localhost/api/escrows/esc_1/evidence"
) {
  return new Request(url, {
    method: "POST",
    body: formData,
  }) as unknown as NextRequest;
}

function makeGetRequest(url = "http://localhost/api/escrows/esc_1/evidence") {
  return new Request(url, {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("escrow stage evidence route", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedUploadEvidenceFile = vi.mocked(uploadEvidenceFile);
  const mockedRequeueEscrowVisionAnalyses = vi.mocked(requeueEscrowVisionAnalyses);
  const mockedProcessPendingVisionAnalyses = vi.mocked(processPendingVisionAnalyses);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated upload", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("uploads stage evidence for participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "seller_1", role: "SELLER" },
    } as never);

    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      status: "FUNDED",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);
    mockedDb.escrowEvidence.count.mockResolvedValue(0 as never);
    mockedUploadEvidenceFile.mockResolvedValue({
      fileUrl: "local://esc_1/stage-proof.jpg",
      storageProvider: "local",
    } as never);
    mockedDb.escrowEvidence.create.mockResolvedValue({
      id: "sev_1",
      escrowId: "esc_1",
      fileName: "stage-proof.jpg",
      fileType: "image/jpeg",
      captureStage: "PRE_SHIPMENT",
      uploadedBy: { id: "seller_1", name: "Seller", email: "seller@example.com" },
    } as never);
    mockedRequeueEscrowVisionAnalyses.mockResolvedValue({
      disputes: 0,
      evidence: 0,
    });
    mockedProcessPendingVisionAnalyses.mockResolvedValue({
      checked: 0,
      completed: 0,
      failed: 0,
      touchedDisputes: 0,
    });

    const formData = new FormData();
    formData.append("file", new File(["proof"], "stage-proof.jpg", { type: "image/jpeg" }));
    formData.append("captureStage", "PRE_SHIPMENT");
    formData.append("evidenceType", "DELIVERY_PROOF");

    const response = await POST(makePostRequest(formData), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(mockedUploadEvidenceFile).toHaveBeenCalled();
    expect(mockedRequeueEscrowVisionAnalyses).toHaveBeenCalledWith("esc_1");
    expect(payload.evidence.id).toBe("sev_1");
  });

  it("returns stage evidence list for authorized participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      stageEvidence: [
        {
          id: "sev_1",
          fileName: "handoff.jpg",
          fileType: "image/jpeg",
          captureStage: "HANDOFF",
        },
      ],
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.evidence).toHaveLength(1);
    expect(payload.evidence[0].captureStage).toBe("HANDOFF");
  });
});
