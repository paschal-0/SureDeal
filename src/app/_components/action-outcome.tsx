"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleX, Info } from "lucide-react";

export type ActionOutcomeTone = "success" | "partial" | "failure";

interface ActionOutcomeProps {
  tone: ActionOutcomeTone;
  actionSummary: string;
  affectedCount: number;
  timestamp: string;
  nextBestAction?: {
    label: string;
    href?: string;
    onClick?: () => void;
  };
}

function toneStyles(tone: ActionOutcomeTone) {
  if (tone === "success") {
    return {
      wrap: "border-[#006C52]/20 bg-[#73FCCF]/15 text-[#00513D]",
      icon: <CheckCircle2 className="h-4 w-4" />,
      badge: "bg-[#006C52]/10 text-[#006C52]",
      label: "Success",
    };
  }
  if (tone === "partial") {
    return {
      wrap: "border-[#F59E0B]/30 bg-[#FFF7E6] text-[#92400E]",
      icon: <AlertTriangle className="h-4 w-4" />,
      badge: "bg-[#F59E0B]/10 text-[#B45309]",
      label: "Partial Success",
    };
  }
  return {
    wrap: "border-[#BA1A1A]/25 bg-[#FFDAD6] text-[#93000A]",
    icon: <CircleX className="h-4 w-4" />,
    badge: "bg-[#BA1A1A]/10 text-[#BA1A1A]",
    label: "Failure",
  };
}

export function ActionOutcome({
  tone,
  actionSummary,
  affectedCount,
  timestamp,
  nextBestAction,
}: ActionOutcomeProps) {
  const styles = toneStyles(tone);

  return (
    <div className={`rounded-xl border px-3 py-3 text-xs ${styles.wrap}`}>
      <div className="mb-2 flex items-center gap-2">
        {styles.icon}
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${styles.badge}`}>
          {styles.label}
        </span>
      </div>
      <p className="font-semibold">{actionSummary}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] uppercase tracking-wider opacity-90">
        <span>Affected: {affectedCount}</span>
        <span>Time: {timestamp}</span>
      </div>
      {nextBestAction ? (
        <div className="mt-2">
          {nextBestAction.href ? (
            <Link href={nextBestAction.href} className="inline-flex items-center gap-1 font-semibold hover:underline">
              <Info className="h-3 w-3" />
              {nextBestAction.label}
            </Link>
          ) : (
            <button
              type="button"
              onClick={nextBestAction.onClick}
              className="inline-flex items-center gap-1 font-semibold hover:underline"
            >
              <Info className="h-3 w-3" />
              {nextBestAction.label}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

