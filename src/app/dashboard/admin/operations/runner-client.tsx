"use client";

import { useState } from "react";
import { Loader2, Play } from "lucide-react";

type OperationKind = "lifecycle" | "reconciliation";

interface RunResponse {
  message?: string;
  summary?: Record<string, unknown>;
  error?: string;
}

function formatSummary(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AdminOperationsRunner() {
  const [lifecycleLimit, setLifecycleLimit] = useState("50");
  const [reconciliationLimit, setReconciliationLimit] = useState("50");
  const [disputeEscalationDays, setDisputeEscalationDays] = useState("");

  const [loading, setLoading] = useState<OperationKind | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [lastSummary, setLastSummary] = useState<Record<string, unknown> | null>(null);

  const runOperation = async (kind: OperationKind) => {
    setLoading(kind);
    setError("");
    setSuccess("");

    try {
      const endpoint =
        kind === "lifecycle"
          ? "/api/admin/lifecycle/run"
          : "/api/admin/reconciliation/run";

      const payload =
        kind === "lifecycle"
          ? {
              limit: Number.parseInt(lifecycleLimit || "50", 10),
              ...(disputeEscalationDays
                ? {
                    disputeEscalationDays: Number.parseInt(
                      disputeEscalationDays,
                      10
                    ),
                  }
                : {}),
            }
          : {
              limit: Number.parseInt(reconciliationLimit || "50", 10),
            };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as RunResponse;

      if (!response.ok) {
        setError(data.error || "Operation failed");
        setLoading(null);
        return;
      }

      setSuccess(
        data.message ||
          (kind === "lifecycle"
            ? "Lifecycle automation completed."
            : "Reconciliation completed.")
      );
      setLastSummary(data.summary || null);
    } catch {
      setError("Operation failed. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm">
          {success}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h2 className="text-lg font-semibold mb-3">Lifecycle Automation</h2>
          <p className="text-sd-text-muted text-sm mb-4">
            Runs expiry, auto-release, and dispute SLA escalation transitions.
          </p>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-sd-text-muted mb-1">Batch Limit</label>
              <input
                className="input-field"
                value={lifecycleLimit}
                onChange={(e) => setLifecycleLimit(e.target.value)}
                inputMode="numeric"
              />
            </div>
            <div>
              <label className="block text-xs text-sd-text-muted mb-1">
                Dispute Escalation Days (optional override)
              </label>
              <input
                className="input-field"
                value={disputeEscalationDays}
                onChange={(e) => setDisputeEscalationDays(e.target.value)}
                inputMode="numeric"
                placeholder="Use system default when empty"
              />
            </div>
          </div>

          <button
            onClick={() => runOperation("lifecycle")}
            disabled={!!loading}
            className="btn-primary mt-4"
          >
            {loading === "lifecycle" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Play className="w-4 h-4" /> Run Lifecycle Job
              </>
            )}
          </button>
        </div>

        <div className="glass-card p-5">
          <h2 className="text-lg font-semibold mb-3">Financial Reconciliation</h2>
          <p className="text-sd-text-muted text-sm mb-4">
            Verifies pending funding/payout/refund records against provider state.
          </p>

          <div>
            <label className="block text-xs text-sd-text-muted mb-1">Batch Limit</label>
            <input
              className="input-field"
              value={reconciliationLimit}
              onChange={(e) => setReconciliationLimit(e.target.value)}
              inputMode="numeric"
            />
          </div>

          <button
            onClick={() => runOperation("reconciliation")}
            disabled={!!loading}
            className="btn-primary mt-4"
          >
            {loading === "reconciliation" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Play className="w-4 h-4" /> Run Reconciliation
              </>
            )}
          </button>
        </div>
      </div>

      <div className="glass-card p-5">
        <h2 className="text-lg font-semibold mb-3">Last Run Summary</h2>
        {!lastSummary ? (
          <p className="text-sd-text-muted text-sm">
            No operation has been run in this session yet.
          </p>
        ) : (
          <pre className="text-xs overflow-x-auto bg-sd-bg-dark/60 border border-sd-border rounded-lg p-3">
            {formatSummary(lastSummary)}
          </pre>
        )}
      </div>
    </div>
  );
}
