"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

interface TrustInlineActionsClientProps {
  actorId: string;
  disputeId: string | null;
  focusUserId: string | null;
}

export function TrustInlineActionsClient({
  actorId,
  disputeId,
  focusUserId,
}: TrustInlineActionsClientProps) {
  const [assignState, setAssignState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [evidenceState, setEvidenceState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [kycState, setKycState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [kycNote, setKycNote] = useState("");
  const [kycStatus, setKycStatus] = useState<"PENDING" | "VERIFIED" | "REJECTED">("PENDING");

  const canAssign = Boolean(disputeId);
  const canKyc = Boolean(focusUserId);
  const canRequestEvidence = Boolean(disputeId);

  const statusLabel = useMemo(() => {
    if (assignState === "done" || evidenceState === "done" || kycState === "done") return "Completed";
    if (assignState === "loading" || evidenceState === "loading" || kycState === "loading") return "Processing";
    return "Ready";
  }, [assignState, evidenceState, kycState]);

  async function assignToSelf() {
    if (!disputeId) return;
    setError("");
    setAssignState("loading");
    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/assign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeId: actorId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setAssignState("error");
        setError(payload.error || "Failed to assign dispute.");
        return;
      }
      setAssignState("done");
    } catch {
      setAssignState("error");
      setError("Failed to assign dispute.");
    }
  }

  async function requestEvidence() {
    if (!disputeId) return;
    setError("");
    setEvidenceState("loading");
    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "EVIDENCE_REQUESTED",
          notes: evidenceNote.trim() || "Additional evidence requested from parties.",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setEvidenceState("error");
        setError(payload.error || "Failed to request evidence.");
        return;
      }
      setEvidenceState("done");
      setEvidenceNote("");
    } catch {
      setEvidenceState("error");
      setError("Failed to request evidence.");
    }
  }

  async function applyKyc() {
    if (!focusUserId) return;
    setError("");
    setKycState("loading");
    try {
      const response = await fetch(`/api/admin/users/${focusUserId}/kyc`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kycStatus,
          notes: kycNote.trim() || `KYC moved to ${kycStatus}`,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setKycState("error");
        setError(payload.error || "Failed to apply KYC decision.");
        return;
      }
      setKycState("done");
      setKycNote("");
    } catch {
      setKycState("error");
      setError("Failed to apply KYC decision.");
    }
  }

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-3">
      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Assign Dispute
        </p>
        <p className="mt-1 text-xs text-[#444935] dark:text-[#9EA8CC]">
          Claim top queue dispute directly from dashboard.
        </p>
        <button
          type="button"
          onClick={assignToSelf}
          disabled={!canAssign || assignState === "loading"}
          className="mt-4 w-full rounded-full bg-[#C8F542] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
        >
          {assignState === "loading" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Assign to Me"}
        </button>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Request Evidence
        </p>
        <textarea
          value={evidenceNote}
          onChange={(event) => setEvidenceNote(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Reason for evidence request..."
        />
        <button
          type="button"
          onClick={requestEvidence}
          disabled={!canRequestEvidence || evidenceState === "loading"}
          className="mt-3 w-full rounded-full bg-[#E7E9E2] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB] disabled:opacity-60"
        >
          {evidenceState === "loading" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Push Request"}
        </button>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          KYC Decision
        </p>
        <select
          value={kycStatus}
          onChange={(event) => setKycStatus(event.target.value as "PENDING" | "VERIFIED" | "REJECTED")}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
        >
          <option value="PENDING">Set Pending</option>
          <option value="VERIFIED">Approve</option>
          <option value="REJECTED">Reject</option>
        </select>
        <textarea
          value={kycNote}
          onChange={(event) => setKycNote(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Reason / decision note..."
        />
        <button
          type="button"
          onClick={applyKyc}
          disabled={!canKyc || kycState === "loading"}
          className="mt-3 w-full rounded-full bg-[#C8F542] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
        >
          {kycState === "loading" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Apply Decision"}
        </button>
      </div>

      <div className="lg:col-span-3">
        <p className="text-xs text-[#747963] dark:text-[#8B97B5]">Action status: {statusLabel}</p>
        {error ? <p className="mt-1 text-xs text-[#93000A]">{error}</p> : null}
      </div>
    </div>
  );
}
