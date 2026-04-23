"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  PencilLine,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";

type OpenDisputeStatus = "OPEN" | "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED";

interface AdminDisputeTriageActionsProps {
  disputeId: string;
  currentAdminId: string;
  assignedAdminId: string | null;
  currentStatus: OpenDisputeStatus;
}

const STATUS_OPTIONS: Array<{ label: string; value: OpenDisputeStatus }> = [
  { label: "Investigation", value: "UNDER_REVIEW" },
  { label: "Awaiting Evidence", value: "EVIDENCE_REQUESTED" },
  { label: "Arbitration", value: "ESCALATED" },
  { label: "New", value: "OPEN" },
];

export function AdminDisputeTriageActions({
  disputeId,
  currentAdminId,
  assignedAdminId,
  currentStatus,
}: AdminDisputeTriageActionsProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<OpenDisputeStatus>(currentStatus);
  const [loading, setLoading] = useState<
    "assign" | "unassign" | "status" | "seller" | "buyer" | null
  >(null);
  const [error, setError] = useState("");

  const isUnassigned = !assignedAdminId;
  const isAssignedToMe = assignedAdminId === currentAdminId;

  const updateAssignment = async (assigneeId: string | null) => {
    setLoading(assigneeId ? "assign" : "unassign");
    setError("");

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/assign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeId }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to update assignment");
        setLoading(null);
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  const updateDisputeStatus = async () => {
    setLoading("status");
    setError("");

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          notes: notes || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to update dispute status");
        setLoading(null);
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  const resolveDispute = async (decision: "RESOLVED_SELLER" | "RESOLVED_BUYER") => {
    setLoading(decision === "RESOLVED_SELLER" ? "seller" : "buyer");
    setError("");

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          notes: notes || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to resolve dispute");
        setLoading(null);
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      <div className="flex items-center justify-end gap-2">
        {isUnassigned ? (
          <button
            type="button"
            onClick={() => updateAssignment(currentAdminId)}
            disabled={!!loading}
            className="rounded-lg bg-[#C8F542] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-[#566E00] transition-all hover:brightness-105 disabled:opacity-60"
          >
            {loading === "assign" ? "Assigning..." : "Assign To Me"}
          </button>
        ) : (
          <>
            <button
              type="button"
              title="Update status / notes"
              onClick={() => setOpen(true)}
              className="rounded-lg p-2 text-[#006C52] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
            >
              <PencilLine className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-lg bg-[#191C18] px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-[#F8FAF3] transition-transform hover:scale-105"
            >
              Resolve
            </button>
          </>
        )}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191C18]/50 p-4">
          <div className="w-full max-w-xl rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="font-headline text-xl font-bold text-[#191C18] dark:text-[#EFF2EB]">
                  Dispute Actions
                </h3>
                <p className="font-ledger text-xs text-[#747963] dark:text-[#8B97B5]">{disputeId}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 text-[#747963] dark:text-[#8B97B5] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] hover:text-[#191C18] dark:text-[#EFF2EB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Internal Notes
                </label>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  className="min-h-[92px] w-full resize-y rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F8FAF3] dark:bg-[#050813] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                  placeholder="Optional context for audit trail..."
                />
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Status Workflow
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={status}
                    onChange={(event) => setStatus(event.target.value as OpenDisputeStatus)}
                    className="w-full rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F8FAF3] dark:bg-[#050813] px-3 py-2 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={updateDisputeStatus}
                    disabled={!!loading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#D9DBD4] disabled:opacity-60"
                  >
                    {loading === "status" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PencilLine className="h-4 w-4" />
                    )}
                    Update
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Resolution Decision
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => resolveDispute("RESOLVED_SELLER")}
                    disabled={!!loading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#191C18] px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#F8FAF3] transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    {loading === "seller" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" />
                    )}
                    Release Seller
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveDispute("RESOLVED_BUYER")}
                    disabled={!!loading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#93000A] transition-colors hover:bg-[#ffc9c2] disabled:opacity-60"
                  >
                    {loading === "buyer" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RotateCcw className="h-4 w-4" />
                    )}
                    Refund Buyer
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-4">
                {isAssignedToMe ? (
                  <button
                    type="button"
                    onClick={() => updateAssignment(null)}
                    disabled={!!loading}
                    className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-widest text-[#93000A] transition-colors hover:bg-[#FFDAD6]/70 disabled:opacity-60"
                  >
                    {loading === "unassign" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserX className="h-4 w-4" />
                    )}
                    Unassign
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateAssignment(currentAdminId)}
                    disabled={!!loading}
                    className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-widest text-[#006C52] transition-colors hover:bg-[#E7F9A2]/50 disabled:opacity-60"
                  >
                    {loading === "assign" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                    Assign To Me
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 px-3 py-2 text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
                >
                  Close
                </button>
              </div>

              {error ? (
                <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                  {error}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}


