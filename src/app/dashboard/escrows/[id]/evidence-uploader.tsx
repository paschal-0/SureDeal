"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, Upload } from "lucide-react";
import {
  DISPUTE_EVIDENCE_TYPE_OPTIONS,
  EVIDENCE_CAPTURE_STAGE_OPTIONS,
} from "@/lib/dispute-evidence";
import { maxEvidenceFileSizeForMimeType } from "@/lib/evidence-config";

interface EvidenceUploaderProps {
  disputeId: string;
}

export function EvidenceUploader({ disputeId }: EvidenceUploaderProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [evidenceType, setEvidenceType] = useState("ORDER_PROOF");
  const [captureStage, setCaptureStage] = useState("DISPUTE");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const upload = async () => {
    if (!file) {
      setError("Select a file to upload.");
      return;
    }

    const maxBytes = maxEvidenceFileSizeForMimeType(file.type);
    if (file.size > maxBytes) {
      setError(`File exceeds ${Math.round(maxBytes / (1024 * 1024))}MB limit.`);
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const payload = new FormData();
      payload.append("file", file);
      payload.append("evidenceType", evidenceType);
      payload.append("captureStage", captureStage);
      payload.append("capturedAt", new Date().toISOString());
      payload.append(
        "captureContext",
        JSON.stringify({
          deviceTimeIso: new Date().toISOString(),
          userAgent:
            typeof window !== "undefined" ? window.navigator.userAgent : undefined,
        })
      );
      if (description.trim()) payload.append("description", description.trim());

      const response = await fetch(`/api/disputes/${disputeId}/evidence`, {
        method: "POST",
        body: payload,
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to upload evidence.");
        setLoading(false);
        return;
      }

      setFile(null);
      setDescription("");
      setSuccess("Evidence uploaded.");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-5 space-y-3 rounded-[24px] border border-dashed border-[#C4C9AF] dark:border-[#2A3550] p-4">
      <label className="flex cursor-pointer items-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/40 bg-[#F8FAF3] dark:bg-[#050813] px-4 py-2.5">
        <Paperclip className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
        <span className="truncate text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
          {file ? file.name : "Choose file"}
        </span>
        <input
          type="file"
          className="hidden"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
      </label>
      <textarea
        className="min-h-[72px] w-full resize-y rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-2 focus:ring-[#C8F542]"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Optional evidence note"
        maxLength={500}
      />
      <select
        value={evidenceType}
        onChange={(event) => setEvidenceType(event.target.value)}
        className="w-full rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
      >
        {DISPUTE_EVIDENCE_TYPE_OPTIONS.map((option) => (
          <option key={option.code} value={option.code}>
            {option.label}
          </option>
        ))}
      </select>
      <select
        value={captureStage}
        onChange={(event) => setCaptureStage(event.target.value)}
        className="w-full rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
      >
        {EVIDENCE_CAPTURE_STAGE_OPTIONS.map((option) => (
          <option key={option.code} value={option.code}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-2 text-xs text-[#93000A]">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-xl border border-[#007431]/20 bg-[#85FB9A]/20 p-2 text-xs text-[#007431]">
          {success}
        </div>
      ) : null}
      <button
        type="button"
        onClick={upload}
        disabled={loading}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] py-2.5 text-xs font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D] disabled:opacity-70"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        Upload Proof
      </button>
    </div>
  );
}

