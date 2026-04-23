"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

type EscalationLevel = "L1" | "L2" | "LEGAL_OPS";

type AssignmentRow = {
  id: string;
  escrowTitle: string;
  status: string;
  priority: string;
  escalationLevel: string;
  reviewState: string;
  assignedAdminId: string | null;
  assignedAdminLabel: string;
  amountLabel: string;
  reasonLabel: string;
  riskLabel: string;
  slaDueLabel: string;
  ageLabel: string;
};

type AdminOption = {
  id: string;
  label: string;
  role: string;
};

interface TrustAssignmentBoardClientProps {
  currentAdminId: string;
  admins: AdminOption[];
  rows: AssignmentRow[];
}

export function TrustAssignmentBoardClient({
  currentAdminId,
  admins,
  rows,
}: TrustAssignmentBoardClientProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [escalationReason, setEscalationReason] = useState("");
  const [loading, setLoading] = useState<
    "assign" | "assignMe" | "autoRoute" | "escalate" | null
  >(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const allSelected = useMemo(
    () => rows.length > 0 && selectedIds.length === rows.length,
    [rows.length, selectedIds.length]
  );

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    setSelectedIds((prev) => (prev.length === rows.length ? [] : rows.map((row) => row.id)));
  };

  const runBulkAssign = async (nextAssigneeId: string | null, mode: "assign" | "assignMe") => {
    if (selectedIds.length === 0) {
      setError("Select at least one case.");
      return;
    }

    setError("");
    setInfo("");
    setLoading(mode);

    try {
      const response = await fetch("/api/admin/disputes/bulk-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disputeIds: selectedIds,
          assigneeId: nextAssigneeId,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update assignment.");
        setLoading(null);
        return;
      }

      setInfo(`Assigned ${data.result?.affectedCount ?? selectedIds.length} case(s).`);
      setSelectedIds([]);
      router.refresh();
    } catch {
      setError("Failed to update assignment.");
    } finally {
      setLoading(null);
    }
  };

  const runAutoRoute = async () => {
    if (selectedIds.length === 0) {
      setError("Select at least one case.");
      return;
    }

    setError("");
    setInfo("");
    setLoading("autoRoute");

    try {
      const response = await fetch("/api/admin/disputes/auto-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disputeIds: selectedIds }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to auto-route selected cases.");
        setLoading(null);
        return;
      }

      setInfo(`Auto-routed ${data.routedCount ?? 0} case(s).`);
      setSelectedIds([]);
      router.refresh();
    } catch {
      setError("Failed to auto-route selected cases.");
    } finally {
      setLoading(null);
    }
  };

  const runEscalation = async (level: EscalationLevel) => {
    if (selectedIds.length === 0) {
      setError("Select at least one case.");
      return;
    }
    if (escalationReason.trim().length < 12) {
      setError("Escalation reason must be at least 12 characters.");
      return;
    }

    setError("");
    setInfo("");
    setLoading("escalate");

    try {
      const results = await Promise.all(
        selectedIds.map(async (disputeId) => {
          const response = await fetch(`/api/admin/disputes/${disputeId}/escalate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ level, reason: escalationReason.trim() }),
          });
          const payload = await response.json().catch(() => ({}));
          return { ok: response.ok, payload };
        })
      );

      const failed = results.filter((result) => !result.ok);
      if (failed.length > 0) {
        setError(
          failed[0].payload?.error || `Failed to escalate ${failed.length} selected case(s).`
        );
        setLoading(null);
        return;
      }

      setInfo(`Escalated ${selectedIds.length} case(s) to ${level}.`);
      setSelectedIds([]);
      setEscalationReason("");
      router.refresh();
    } catch {
      setError("Failed to escalate selected cases.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white p-4 dark:bg-[#111A42]">
        <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr_1fr]">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Bulk Assignment
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <select
                value={assigneeId}
                onChange={(event) => setAssigneeId(event.target.value)}
                className="min-w-[220px] rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] px-3 py-2 text-sm dark:border-[#2A3550]/30 dark:bg-[#050813]"
              >
                <option value="">Select assignee...</option>
                {admins.map((admin) => (
                  <option key={admin.id} value={admin.id}>
                    {admin.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => runBulkAssign(assigneeId || null, "assign")}
                disabled={loading !== null}
                className="rounded-xl bg-[#C8F542] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#566E00] disabled:opacity-60"
              >
                {loading === "assign" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
              </button>
              <button
                type="button"
                onClick={() => runBulkAssign(currentAdminId, "assignMe")}
                disabled={loading !== null}
                className="rounded-xl bg-[#E7E9E2] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#191C18] disabled:opacity-60 dark:bg-[#171F3D] dark:text-[#EFF2EB]"
              >
                {loading === "assignMe" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Assign To Me"}
              </button>
              <button
                type="button"
                onClick={() => runBulkAssign(null, "assign")}
                disabled={loading !== null}
                className="rounded-xl border border-[#C4C9AF] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#444935] disabled:opacity-60 dark:border-[#2A3550]/30 dark:text-[#9EA8CC]"
              >
                Unassign
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Auto Routing
            </p>
            <p className="mt-2 text-xs text-[#444935] dark:text-[#9EA8CC]">
              Fraud/high-amount/critical risk routes to senior reviewer pool.
            </p>
            <button
              type="button"
              onClick={runAutoRoute}
              disabled={loading !== null}
              className="mt-3 rounded-xl bg-[#191C18] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-white disabled:opacity-60"
            >
              {loading === "autoRoute" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Auto-Route Selected"}
            </button>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Escalation (Reason Required)
            </p>
            <textarea
              value={escalationReason}
              onChange={(event) => setEscalationReason(event.target.value)}
              placeholder="Why this should move to L1/L2/Legal-Ops..."
              className="mt-2 h-20 w-full rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] p-2 text-xs dark:border-[#2A3550]/30 dark:bg-[#050813]"
            />
            <div className="mt-2 flex gap-2">
              {(["L1", "L2", "LEGAL_OPS"] as EscalationLevel[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => runEscalation(level)}
                  disabled={loading !== null}
                  className="rounded-lg bg-[#FFDAD6] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#93000A] disabled:opacity-60"
                >
                  {level}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error ? (
          <p className="mt-3 rounded-xl bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">{error}</p>
        ) : null}
        {info ? (
          <p className="mt-3 rounded-xl bg-[#E7F9A2] px-3 py-2 text-xs text-[#445B00]">{info}</p>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-3xl border border-[#C4C9AF]/40 bg-white dark:border-[#2A3550]/30 dark:bg-[#111A42]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E1E3DD] dark:border-[#2A3550]/30">
            <tr className="text-[10px] uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              <th className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select all"
                />
              </th>
              <th className="px-4 py-3">Case</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Escalation</th>
              <th className="px-4 py-3">SLA Due</th>
              <th className="px-4 py-3">Age</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-sm text-[#444935] dark:text-[#9EA8CC]" colSpan={8}>
                  No open disputes available.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-[#E1E3DD] dark:border-[#2A3550]/20">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.id)}
                      onChange={() => toggleSelection(row.id)}
                      aria-label={`Select ${row.id}`}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-semibold">#{row.id.slice(0, 8)}</p>
                      <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
                        {row.escrowTitle} | {row.amountLabel}
                      </p>
                      <p className="text-[11px] text-[#747963] dark:text-[#8B97B5]">
                        {row.reasonLabel} | {row.riskLabel}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.assignedAdminLabel}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[#E7E9E2] px-2 py-1 text-[10px] font-bold uppercase dark:bg-[#171F3D]">
                      {row.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold">{row.status}</p>
                    <p className="text-[11px] text-[#747963] dark:text-[#8B97B5]">{row.reviewState}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.escalationLevel}</td>
                  <td className="px-4 py-3 text-xs">{row.slaDueLabel}</td>
                  <td className="px-4 py-3 text-xs">{row.ageLabel}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
