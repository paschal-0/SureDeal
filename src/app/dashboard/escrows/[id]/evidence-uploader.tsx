"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip } from "lucide-react";
import { MAX_EVIDENCE_FILE_SIZE_BYTES } from "@/lib/evidence-config";

interface EvidenceUploaderProps {
  disputeId: string;
}

export function EvidenceUploader({ disputeId }: EvidenceUploaderProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const upload = async () => {
    if (!file) {
      setError("Select a file to upload.");
      return;
    }

    if (file.size > MAX_EVIDENCE_FILE_SIZE_BYTES) {
      setError(
        `File exceeds ${Math.round(MAX_EVIDENCE_FILE_SIZE_BYTES / (1024 * 1024))}MB limit.`
      );
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const payload = new FormData();
      payload.append("file", file);
      if (description.trim()) {
        payload.append("description", description.trim());
      }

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
    <div className="mt-3 p-4 rounded-lg border border-sd-border bg-sd-bg-dark/50 space-y-3">
      <p className="text-xs text-sd-text-muted">Add more evidence</p>
      <label className="input-field flex items-center gap-2 cursor-pointer">
        <Paperclip className="w-4 h-4 text-sd-text-muted" />
        <span className="text-sm text-sd-text-muted">
          {file ? file.name : "Choose file"}
        </span>
        <input
          type="file"
          className="hidden"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
      </label>
      <textarea
        className="input-field min-h-[72px] resize-y"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Optional evidence note"
        maxLength={500}
      />
      {error && (
        <div className="p-2 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-xs">
          {error}
        </div>
      )}
      {success && (
        <div className="p-2 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-xs">
          {success}
        </div>
      )}
      <button
        type="button"
        onClick={upload}
        disabled={loading}
        className="btn-secondary !py-2 !px-3 text-xs justify-center"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Upload Evidence"}
      </button>
    </div>
  );
}
