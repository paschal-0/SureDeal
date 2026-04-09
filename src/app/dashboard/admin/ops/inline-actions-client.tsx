"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

interface OpsInlineActionsClientProps {
  defaultExceptionId: string | null;
  defaultUserId: string | null;
}

export function OpsInlineActionsClient({
  defaultExceptionId,
  defaultUserId,
}: OpsInlineActionsClientProps) {
  const [exceptionId, setExceptionId] = useState(defaultExceptionId || "");
  const [userId, setUserId] = useState(defaultUserId || "");
  const [stateReason, setStateReason] = useState("Policy enforcement action");
  const [targetState, setTargetState] = useState<"ACTIVE" | "SUSPENDED">("SUSPENDED");
  const [note, setNote] = useState("Manual review from operations dashboard");
  const [action, setAction] = useState<"lifecycle" | "reconcile" | "resolve" | "state" | null>(null);
  const [error, setError] = useState("");

  const readiness = useMemo(() => {
    if (action) return "Processing";
    return "Ready";
  }, [action]);

  async function runLifecycle() {
    setError("");
    setAction("lifecycle");
    try {
      const response = await fetch("/api/admin/lifecycle/run", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Lifecycle run failed.");
      }
    } catch {
      setError("Lifecycle run failed.");
    } finally {
      setAction(null);
    }
  }

  async function runReconcile() {
    setError("");
    setAction("reconcile");
    try {
      const response = await fetch("/api/admin/reconciliation/run", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Reconciliation run failed.");
      }
    } catch {
      setError("Reconciliation run failed.");
    } finally {
      setAction(null);
    }
  }

  async function resolveException() {
    if (!exceptionId.trim()) {
      setError("Exception transaction ID is required.");
      return;
    }
    setError("");
    setAction("resolve");
    try {
      const response = await fetch(`/api/admin/finance/${exceptionId.trim()}/manual-resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: note.trim() || "Manual resolution from dashboard" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to resolve exception.");
      }
    } catch {
      setError("Failed to resolve exception.");
    } finally {
      setAction(null);
    }
  }

  async function applyState() {
    if (!userId.trim()) {
      setError("User ID is required for state enforcement.");
      return;
    }
    setError("");
    setAction("state");
    try {
      const response = await fetch(`/api/admin/users/${userId.trim()}/state`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountState: targetState,
          reason: stateReason.trim().length >= 8 ? stateReason.trim() : "State change from operations dashboard",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to update account state.");
      }
    } catch {
      setError("Failed to update account state.");
    } finally {
      setAction(null);
    }
  }

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-3">
      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Jobs & Runs
        </p>
        <div className="mt-3 grid gap-2">
          <button
            type="button"
            onClick={runLifecycle}
            disabled={action !== null}
            className="rounded-full bg-[#C8F542] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
          >
            {action === "lifecycle" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Run Lifecycle"}
          </button>
          <button
            type="button"
            onClick={runReconcile}
            disabled={action !== null}
            className="rounded-full bg-[#E7E9E2] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB] disabled:opacity-60"
          >
            {action === "reconcile" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Run Reconciliation"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Finance Exception
        </p>
        <input
          value={exceptionId}
          onChange={(event) => setExceptionId(event.target.value)}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Transaction ID"
        />
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Resolution reason..."
        />
        <button
          type="button"
          onClick={resolveException}
          disabled={action !== null}
          className="mt-3 w-full rounded-full bg-[#C8F542] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
        >
          {action === "resolve" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Resolve Exception"}
        </button>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Account Enforcement
        </p>
        <input
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="User ID"
        />
        <select
          value={targetState}
          onChange={(event) => setTargetState(event.target.value as "ACTIVE" | "SUSPENDED")}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
        >
          <option value="SUSPENDED">Suspend account</option>
          <option value="ACTIVE">Reactivate account</option>
        </select>
        <textarea
          value={stateReason}
          onChange={(event) => setStateReason(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Reason (min 8 chars)..."
        />
        <button
          type="button"
          onClick={applyState}
          disabled={action !== null}
          className="mt-3 w-full rounded-full bg-[#E7E9E2] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB] disabled:opacity-60"
        >
          {action === "state" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Apply State"}
        </button>
      </div>

      <div className="lg:col-span-3">
        <p className="text-xs text-[#747963] dark:text-[#8B97B5]">Action status: {readiness}</p>
        {error ? <p className="mt-1 text-xs text-[#93000A]">{error}</p> : null}
      </div>
    </div>
  );
}
