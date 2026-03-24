"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Paperclip } from "lucide-react";
import {
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  MAX_EVIDENCE_FILES_PER_DISPUTE,
} from "@/lib/evidence-config";

const DISPUTE_REASONS = [
  { value: "NON_DELIVERY", label: "Non-delivery" },
  { value: "NOT_AS_DESCRIBED", label: "Not as described" },
  { value: "DAMAGED", label: "Damaged item/service quality issue" },
  { value: "FRAUD", label: "Fraud or suspicious activity" },
  { value: "CHARGEBACK", label: "Chargeback related" },
  { value: "OTHER", label: "Other" },
];

export function DisputeForm({ escrowId }: { escrowId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("NON_DELIVERY");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

        const uploadResponse = await fetch(
          `/api/disputes/${data.dispute.id}/evidence`,
          {
            method: "POST",
            body: payload,
          }
        );

        if (!uploadResponse.ok) {
          const uploadData = await uploadResponse.json().catch(() => ({}));
          uploadedErrors.push(uploadData.error || file.name);
        }
      }

      if (uploadedErrors.length > 0) {
        setError(
          `Dispute opened, but some evidence files failed to upload: ${uploadedErrors.join(
            ", "
          )}`
        );
      }

      router.push(`/dashboard/escrows/${escrowId}`);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-card p-6 space-y-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-5 h-5 text-sd-warning" />
        <h2 className="text-lg font-semibold">Open Dispute</h2>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-2">Reason</label>
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="input-field"
          required
        >
          {DISPUTE_REASONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Describe the issue
        </label>
        <textarea
          className="input-field min-h-[140px] resize-y"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Explain exactly what happened. Include timelines, agreement terms, and what resolution you expect."
          minLength={20}
          maxLength={5000}
          required
        />
        <p className="text-xs text-sd-text-muted mt-1">
          Minimum 20 characters. Be specific for faster resolution.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Evidence Files</label>
        <label className="input-field flex items-center gap-2 cursor-pointer">
          <Paperclip className="w-4 h-4 text-sd-text-muted" />
          <span className="text-sm text-sd-text-muted">
            Upload PDFs, images, or text files
          </span>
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
        {files.length > 0 && (
          <div className="mt-2 space-y-1">
            {files.map((file) => {
              const tooLarge = file.size > MAX_EVIDENCE_FILE_SIZE_BYTES;
              return (
                <p
                  key={`${file.name}-${file.size}`}
                  className={`text-xs ${
                    tooLarge ? "text-sd-danger" : "text-sd-text-muted"
                  }`}
                >
                  {file.name} ({Math.ceil(file.size / 1024)} KB)
                  {tooLarge ? " - exceeds size limit" : ""}
                </p>
              );
            })}
          </div>
        )}
        <p className="text-xs text-sd-text-muted mt-1">
          Up to {MAX_EVIDENCE_FILES_PER_DISPUTE} files, max{" "}
          {Math.round(MAX_EVIDENCE_FILE_SIZE_BYTES / (1024 * 1024))}MB each.
        </p>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="btn-primary justify-center w-full"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          "Submit Dispute"
        )}
      </button>
    </form>
  );
}
