export const MAX_EVIDENCE_FILES_PER_DISPUTE = 10;
export const MAX_STAGE_EVIDENCE_FILES_PER_ESCROW = 40;
export const MAX_EVIDENCE_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8MB
export const MAX_VIDEO_EVIDENCE_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

export const ALLOWED_EVIDENCE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "text/plain",
] as const;

export function isAllowedEvidenceMimeType(mimeType: string) {
  return ALLOWED_EVIDENCE_MIME_TYPES.includes(
    mimeType as (typeof ALLOWED_EVIDENCE_MIME_TYPES)[number]
  );
}

export function maxEvidenceFileSizeForMimeType(mimeType: string) {
  if (mimeType.startsWith("video/")) {
    return MAX_VIDEO_EVIDENCE_FILE_SIZE_BYTES;
  }
  return MAX_EVIDENCE_FILE_SIZE_BYTES;
}
