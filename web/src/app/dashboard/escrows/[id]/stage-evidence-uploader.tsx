"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PackageOpen, Upload } from "lucide-react";
import {
  DISPUTE_EVIDENCE_TYPE_OPTIONS,
  EVIDENCE_CAPTURE_STAGE_OPTIONS,
} from "@/lib/dispute-evidence";
import {
  maxEvidenceFileSizeForMimeType,
} from "@/lib/evidence-config";

interface StageEvidenceUploaderProps {
  escrowId: string;
}

export function StageEvidenceUploader({ escrowId }: StageEvidenceUploaderProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [evidenceType, setEvidenceType] = useState("DELIVERY_PROOF");
  const [captureStage, setCaptureStage] = useState("PRE_SHIPMENT");
  const [capturedAt, setCapturedAt] = useState("");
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
      if (capturedAt.trim()) {
        payload.append("capturedAt", new Date(capturedAt).toISOString());
      } else {
        payload.append("capturedAt", new Date().toISOString());
      }
      payload.append(
        "captureContext",
        JSON.stringify({
          deviceTimeIso: new Date().toISOString(),
          userAgent:
            typeof window !== "undefined" ? window.navigator.userAgent : undefined,
        })
      );
      if (description.trim()) payload.append("description", description.trim());

      const response = await fetch(`/api/escrows/${escrowId}/evidence`, {
        method: "POST",
        body: payload,
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to upload stage evidence.");
        setLoading(false);
        return;
      }

      setFile(null);
      setCapturedAt("");
      setDescription("");
      setSuccess("Stage evidence uploaded.");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-5 space-y-3 rounded-[24px] border border-dashed border-[#C4C9AF] dark:border-[#2A3550] p-4">
      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
        <PackageOpen className="h-3.5 w-3.5" />
        Escrow Stage Evidence
      </div>

      <label className="flex cursor-pointer items-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/40 bg-[#F8FAF3] dark:bg-[#050813] px-4 py-2.5">
        <span className="truncate text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
          {file ? file.name : "Choose file"}
        </span>
        <input
          type="file"
          className="hidden"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
      </label>

      <div className="grid gap-2 md:grid-cols-2">
        <select
          value={captureStage}
          onChange={(event) => setCaptureStage(event.target.value)}
          className="rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
        >
          {EVIDENCE_CAPTURE_STAGE_OPTIONS.filter((item) => item.code !== "DISPUTE").map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={evidenceType}
          onChange={(event) => setEvidenceType(event.target.value)}
          className="rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
        >
          {DISPUTE_EVIDENCE_TYPE_OPTIONS.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <input
        type="datetime-local"
        value={capturedAt}
        onChange={(event) => setCapturedAt(event.target.value)}
        className="w-full rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-xs font-semibold tracking-[0.04em] text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
      />

      <textarea
        className="min-h-[72px] w-full resize-y rounded-[16px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-3 py-2.5 text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-2 focus:ring-[#C8F542]"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Optional note about parcel condition or handoff context"
        maxLength={500}
      />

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
        Upload Stage Proof
      </button>
    </div>
  );
}
