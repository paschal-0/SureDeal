export const DISPUTE_EVIDENCE_TYPE_OPTIONS = [
  { code: "ORDER_PROOF", label: "Order proof" },
  { code: "DELIVERY_TRACKING", label: "Delivery tracking" },
  { code: "DELIVERY_PROOF", label: "Delivery proof" },
  { code: "CHAT_LOG", label: "Communication log" },
  { code: "SUPPORTING_MEDIA", label: "Supporting media" },
  { code: "LISTING_SNAPSHOT", label: "Listing snapshot" },
  { code: "ITEM_CONDITION_MEDIA", label: "Item condition media" },
  { code: "DAMAGE_MEDIA", label: "Damage media" },
  { code: "TECHNICAL_REPORT", label: "Technical report" },
  { code: "IDENTITY_PROOF", label: "Identity proof" },
  { code: "TRANSACTION_PROOF", label: "Transaction proof" },
  { code: "EXTERNAL_PROOF", label: "External proof" },
  { code: "PROVIDER_NOTICE", label: "Provider notice" },
  { code: "ACCEPTANCE_PROOF", label: "Acceptance proof" },
] as const;

export const EVIDENCE_CAPTURE_STAGE_OPTIONS = [
  { code: "PRE_SHIPMENT", label: "Pre-shipment" },
  { code: "HANDOFF", label: "Handoff" },
  { code: "DELIVERY", label: "Delivery" },
  { code: "DISPUTE", label: "Dispute evidence" },
] as const;

export type DisputeEvidenceTypeCode = (typeof DISPUTE_EVIDENCE_TYPE_OPTIONS)[number]["code"];
export type EvidenceCaptureStageCode = (typeof EVIDENCE_CAPTURE_STAGE_OPTIONS)[number]["code"];

export function getDisputeEvidenceTypeCodes() {
  return DISPUTE_EVIDENCE_TYPE_OPTIONS.map((option) => option.code);
}

export function isDisputeEvidenceTypeCode(value: string) {
  const normalized = value.trim().toUpperCase();
  return getDisputeEvidenceTypeCodes().includes(normalized as DisputeEvidenceTypeCode);
}

export function getEvidenceCaptureStageCodes() {
  return EVIDENCE_CAPTURE_STAGE_OPTIONS.map((option) => option.code);
}

export function isEvidenceCaptureStageCode(value: string): value is EvidenceCaptureStageCode {
  const normalized = value.trim().toUpperCase();
  return getEvidenceCaptureStageCodes().includes(normalized as EvidenceCaptureStageCode);
}
