import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

const LOCAL_EVIDENCE_PREFIX = "local://";

function sanitizeSegment(input: string) {
  return input.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function randomId() {
  return crypto.randomBytes(8).toString("hex");
}

function getLocalEvidenceRoot() {
  return path.join(process.cwd(), "storage", "evidence");
}

export function isLocalEvidenceUrl(fileUrl: string) {
  return fileUrl.startsWith(LOCAL_EVIDENCE_PREFIX);
}

export function resolveLocalEvidencePath(fileUrl: string) {
  if (!isLocalEvidenceUrl(fileUrl)) {
    throw new Error("Not a local evidence URL.");
  }

  const relativePath = fileUrl.slice(LOCAL_EVIDENCE_PREFIX.length).replace(/\\/g, "/");
  if (!relativePath || relativePath.includes("..")) {
    throw new Error("Invalid local evidence path.");
  }

  return path.join(getLocalEvidenceRoot(), relativePath);
}

async function uploadToLocalStorage(params: {
  buffer: Buffer;
  disputeId: string;
  originalName: string;
}) {
  const disputeFolder = sanitizeSegment(params.disputeId);
  const ext = path.extname(params.originalName || "").slice(0, 10) || ".bin";
  const fileName = `${Date.now()}-${randomId()}${ext}`;
  const relativePath = `${disputeFolder}/${fileName}`;

  const targetDir = path.join(getLocalEvidenceRoot(), disputeFolder);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, fileName), params.buffer);

  return {
    fileUrl: `${LOCAL_EVIDENCE_PREFIX}${relativePath}`,
    storageProvider: "local",
  };
}

async function uploadToCloudinary(params: {
  buffer: Buffer;
  disputeId: string;
  originalName: string;
  mimeType: string;
}) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary configuration is incomplete.");
  }

  const folder = process.env.CLOUDINARY_EVIDENCE_FOLDER || "suredeal/evidence";
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${sanitizeSegment(params.disputeId)}/${Date.now()}-${randomId()}`;
  const signaturePayload = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(signaturePayload).digest("hex");

  const formData = new FormData();
  formData.append(
    "file",
    new Blob([new Uint8Array(params.buffer)], {
      type: params.mimeType || "application/octet-stream",
    }),
    params.originalName || "evidence.bin"
  );
  formData.append("folder", folder);
  formData.append("public_id", publicId);
  formData.append("timestamp", String(timestamp));
  formData.append("api_key", apiKey);
  formData.append("signature", signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(`Cloudinary upload failed: ${response.status} ${payload}`);
  }

  const uploaded = (await response.json()) as {
    secure_url?: string;
  };

  if (!uploaded.secure_url) {
    throw new Error("Cloudinary upload response missing secure_url.");
  }

  return {
    fileUrl: uploaded.secure_url,
    storageProvider: "cloudinary",
  };
}

export async function uploadEvidenceFile(params: {
  buffer: Buffer;
  disputeId: string;
  userId: string;
  originalName: string;
  mimeType: string;
}) {
  const storageMode = (process.env.EVIDENCE_STORAGE_MODE || "local").toLowerCase();

  if (storageMode === "cloudinary") {
    return uploadToCloudinary(params);
  }

  return uploadToLocalStorage(params);
}
