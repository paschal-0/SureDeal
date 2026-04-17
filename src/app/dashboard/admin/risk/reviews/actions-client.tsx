"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

type Decision = "ACKNOWLEDGE" | "REQUEST_STEP_UP" | "TEMP_BLOCK" | "APPROVE" | "REJECT";

export function RiskReviewActions({ caseId }: { caseId: string }) {
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState("");

  async function submit(decision: Decision) {
    setPending(decision);
    setError("");
    try {
      const response = await fetch(`/api/admin/risk/reviews/${caseId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Decision failed");
        return;
      }
      window.location.reload();
    } catch {
      setError("Decision failed");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-end gap-2">
        {([
          ["ACKNOWLEDGE", "Ack", "bg-[#E7E9E2] text-[#444935]"],
          ["REQUEST_STEP_UP", "Step-up", "bg-[#C8F542] text-[#566E00]"],
          ["TEMP_BLOCK", "Temp Block", "bg-[#FFDAD6] text-[#93000A]"],
          ["APPROVE", "Approve", "bg-[#73FCCF] text-[#00513D]"],
          ["REJECT", "Reject", "bg-[#111A42] text-[#EFF2EB]"],
        ] as const).map(([decision, label, tone]) => (
          <button
            key={decision}
            type="button"
            onClick={() => submit(decision)}
            disabled={pending !== null}
            className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-60 ${tone}`}
          >
            {pending === decision ? <Loader2 className="h-3 w-3 animate-spin" /> : label}
          </button>
        ))}
      </div>
      {error ? <p className="text-right text-[10px] text-[#BA1A1A]">{error}</p> : null}
    </div>
  );
}
