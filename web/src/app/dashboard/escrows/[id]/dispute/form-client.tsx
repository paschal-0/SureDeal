"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  UploadCloud,
  Verified,
  X,
  ChevronDown,
  Image as ImageIcon,
} from "lucide-react";
import {
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  MAX_EVIDENCE_FILES_PER_DISPUTE,
} from "@/lib/evidence-config";
import {
  DISPUTE_EVIDENCE_TYPE_OPTIONS,
  EVIDENCE_CAPTURE_STAGE_OPTIONS,
} from "@/lib/dispute-evidence";

const DISPUTE_REASONS = [
  { value: "NON_DELIVERY", label: "Item not delivered" },
  { value: "NOT_AS_DESCRIBED", label: "Item not as described (Damaged/Wrong)" },
  { value: "DAMAGED", label: "Missing essential parts/accessories" },
  { value: "FRAUD", label: "Authenticity concerns" },
  { value: "CHARGEBACK", label: "Chargeback related issue" },
  { value: "OTHER", label: "Other technical issue" },
];

const EVIDENCE_CHECKLIST_BY_REASON: Record<string, string[]> = {
  NON_DELIVERY: ["Order proof", "Delivery tracking", "Communication log"],
  NOT_AS_DESCRIBED: ["Listing snapshot", "Delivery proof", "Item condition media"],
  DAMAGED: ["Delivery proof", "Damage media", "Communication log"],
  FRAUD: ["Identity proof", "Transaction proof", "Communication log"],
  CHARGEBACK: ["Provider notice", "Delivery proof", "Acceptance proof"],
  OTHER: ["Order proof", "Communication log"],
};

export function DisputeForm({ escrowId }: { escrowId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [evidenceType, setEvidenceType] = useState("ORDER_PROOF");
  const [captureStage, setCaptureStage] = useState("DISPUTE");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const validLength = description.trim().length >= 100;
  const totalTooLarge = files.filter((file) => file.size > MAX_EVIDENCE_FILE_SIZE_BYTES).length;
  const canSubmit = reason.length > 0 && validLength && totalTooLarge === 0;

  const remainingChars = useMemo(() => Math.max(0, 100 - description.trim().length), [description]);
  const checklist = EVIDENCE_CHECKLIST_BY_REASON[reason] || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/escrows/${escrowId}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, description }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to open dispute");
        setLoading(false);
        return;
      }

      const uploadedErrors: string[] = [];
      for (const file of files) {
        const payload = new FormData();
        payload.append("file", file);
        payload.append("evidenceType", evidenceType);
        payload.append("captureStage", captureStage);

        const uploadResponse = await fetch(`/api/disputes/${data.dispute.id}/evidence`, {
          method: "POST",
          body: payload,
        });

        if (!uploadResponse.ok) {
          const uploadData = await uploadResponse.json().catch(() => ({}));
          uploadedErrors.push(uploadData.error || file.name);
        }
      }

      if (uploadedErrors.length > 0) {
        setError(`Dispute opened, but some files failed to upload: ${uploadedErrors.join(", ")}`);
      }

      router.push(`/dashboard/escrows/${escrowId}`);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[32px] bg-white p-5 shadow-[0_20px_50px_rgba(25,28,24,0.03)] dark:bg-[#111A42] sm:p-8 md:p-12"
    >
      {error ? (
        <div className="mb-6 rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-3 text-sm text-[#93000A]">
          {error}
        </div>
      ) : null}

      <div className="space-y-10">
        <div className="space-y-4">
          <label htmlFor="reason" className="font-headline text-2xl font-bold tracking-tight sm:text-3xl">
            Nature of Dispute
          </label>
          <div className="relative">
            <select
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full appearance-none rounded-[24px] border-none bg-[#EDEFE8] p-4 pr-12 font-medium text-[#191C18] focus:ring-2 focus:ring-[#C8F542] dark:bg-[#111A42] dark:text-[#EFF2EB] sm:p-5"
              required
            >
              <option value="" disabled>
                Select a primary reason...
              </option>
              {DISPUTE_REASONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
          </div>
          {checklist.length > 0 ? (
            <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
              <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Required Evidence Checklist
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[#444935] dark:text-[#9EA8CC]">
                {checklist.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="flex items-baseline justify-between">
            <label
              htmlFor="description"
              className="font-headline text-2xl font-bold tracking-tight sm:text-3xl"
            >
              Detailed Description
            </label>
            <span className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]">
              {remainingChars > 0 ? `Min. 100 characters (${remainingChars} left)` : "Min. 100 characters"}
            </span>
          </div>
          <textarea
            id="description"
            className="min-h-[180px] w-full resize-none rounded-[28px] border-none bg-[#EDEFE8] p-4 font-medium text-[#191C18] placeholder:text-[#747963] focus:ring-2 focus:ring-[#C8F542] dark:bg-[#111A42] dark:text-[#EFF2EB] dark:text-[#8B97B5] sm:min-h-[220px] sm:p-5"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue in detail, including your attempts to resolve it with the counterparty..."
            maxLength={5000}
            required
          />
        </div>

        <div className="space-y-4">
          <label className="font-headline text-2xl font-bold tracking-tight sm:text-3xl">
            Supporting Evidence
          </label>

          <div className="rounded-[20px] bg-[#EDEFE8] dark:bg-[#111A42] p-4">
            <label className="mb-2 block font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Evidence Type
            </label>
            <select
              value={evidenceType}
              onChange={(event) => setEvidenceType(event.target.value)}
              className="w-full rounded-[16px] border-none bg-white dark:bg-[#0B1227] px-3 py-2.5 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
            >
              {DISPUTE_EVIDENCE_TYPE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
                ))}
              </select>
              <label className="mb-2 mt-3 block font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Capture Stage
              </label>
              <select
                value={captureStage}
                onChange={(event) => setCaptureStage(event.target.value)}
                className="w-full rounded-[16px] border-none bg-white dark:bg-[#0B1227] px-3 py-2.5 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
              >
                {EVIDENCE_CAPTURE_STAGE_OPTIONS.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.label}
                  </option>
                ))}
              </select>
          </div>

          <label className="group flex cursor-pointer flex-col items-center justify-center gap-4 rounded-[28px] border-2 border-dashed border-[#C4C9AF] p-6 text-center transition-colors hover:bg-[#F2F4ED] dark:border-[#2A3550] dark:bg-[#0B1227] sm:p-10">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#C8F542]/30 text-[#4F6600] transition-transform group-hover:scale-110">
              <UploadCloud className="h-8 w-8" />
            </div>
            <div>
              <p className="font-bold text-[#191C18] dark:text-[#EFF2EB]">Click to upload or drag and drop</p>
              <p className="text-sm text-[#747963] dark:text-[#8B97B5]">
                PDF, PNG, or JPG (Max {Math.round(MAX_EVIDENCE_FILE_SIZE_BYTES / (1024 * 1024))}
                MB per file)
              </p>
            </div>
            <input
              type="file"
              className="hidden"
              multiple
              onChange={(event) => {
                const picked = Array.from(event.target.files || []);
                const limited = picked.slice(0, MAX_EVIDENCE_FILES_PER_DISPUTE);
                setFiles(limited);
              }}
            />
          </label>

          {files.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {files.map((file, index) => {
                const tooLarge = file.size > MAX_EVIDENCE_FILE_SIZE_BYTES;
                return (
                  <div
                    key={`${file.name}-${file.size}-${index}`}
                    className="flex items-center justify-between rounded-full bg-[#EDEFE8] dark:bg-[#111A42] px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ImageIcon className={`h-4 w-4 ${tooLarge ? "text-[#BA1A1A]" : "text-[#006C52]"}`} />
                      <span
                        className={`truncate font-mono text-xs font-medium ${
                          tooLarge ? "text-[#BA1A1A]" : "text-[#191C18] dark:text-[#EFF2EB]"
                        }`}
                      >
                        {file.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                      className="text-[#747963] dark:text-[#8B97B5] transition-colors hover:text-[#BA1A1A]"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col items-center justify-between gap-6 border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-6 md:flex-row">
          <div className="flex items-center gap-2">
            <Verified className="h-5 w-5 text-[#3ECFA5]" />
            <span className="font-label text-xs font-semibold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Encrypted Resolution Flow
            </span>
          </div>

          <button
            type="submit"
            disabled={loading || !canSubmit}
            className="w-full rounded-full bg-[#C8F542] px-10 py-4 font-headline text-base font-extrabold text-[#566E00] shadow-lg shadow-[#C8F542]/20 transition-all duration-300 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 md:w-auto md:text-lg"
          >
            {loading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : "Submit Dispute"}
          </button>
        </div>
      </div>
    </form>
  );
}

