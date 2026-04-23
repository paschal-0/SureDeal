"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

type IncidentAction = "ACKNOWLEDGE" | "ASSIGN" | "ESCALATE" | "RESOLVE" | "REOPEN";

export function IncidentActions({
  incidentId,
  actorId,
}: {
  incidentId: string;
  actorId: string;
}) {
  const [pending, setPending] = useState<IncidentAction | null>(null);
  const [error, setError] = useState("");

  async function submit(action: IncidentAction) {
    setPending(action);
    setError("");
    try {
      const response = await fetch(`/api/admin/incidents/${incidentId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          assigneeId: action === "ASSIGN" ? actorId : undefined,
          note: "Updated from incident console",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Action failed");
        return;
      }
      window.location.reload();
    } catch {
      setError("Action failed");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-end gap-2">
        {([
          ["ACKNOWLEDGE", "Ack", "bg-[#E7E9E2] text-[#444935]"],
          ["ASSIGN", "Assign Me", "bg-[#C8F542] text-[#566E00]"],
          ["ESCALATE", "Escalate", "bg-[#FFDAD6] text-[#93000A]"],
          ["RESOLVE", "Resolve", "bg-[#73FCCF] text-[#00513D]"],
          ["REOPEN", "Reopen", "bg-[#111A42] text-[#EFF2EB]"],
        ] as const).map(([action, label, tone]) => (
          <button
            key={action}
            type="button"
            onClick={() => submit(action)}
            disabled={pending !== null}
            className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-60 ${tone}`}
          >
            {pending === action ? <Loader2 className="h-3 w-3 animate-spin" /> : label}
          </button>
        ))}
      </div>
      {error ? <p className="text-right text-[10px] text-[#BA1A1A]">{error}</p> : null}
    </div>
  );
}
