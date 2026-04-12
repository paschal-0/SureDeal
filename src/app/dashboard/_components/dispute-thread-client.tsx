"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, SendHorizontal } from "lucide-react";

type ThreadMessage = {
  id: string;
  message: string;
  authorRole: "BUYER" | "SELLER" | "ADMIN" | "SYSTEM";
  createdAt: string | Date;
  author: {
    id: string;
    name: string | null;
    email: string | null;
  };
};

type ThreadEvent = {
  id: string;
  eventType:
    | "OPENED"
    | "STATUS_CHANGED"
    | "EVIDENCE_UPLOADED"
    | "MESSAGE_POSTED"
    | "ESCALATED"
    | "RESOLVED"
    | "SLA_BREACH";
  title: string;
  detail: string | null;
  createdAt: string | Date;
  actor: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
};

interface DisputeThreadProps {
  disputeId: string;
  currentUserId: string;
  canPost: boolean;
  messages: ThreadMessage[];
  events: ThreadEvent[];
}

function itemTimestamp(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return date.getTime();
}

function formatStamp(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function DisputeThreadClient({
  disputeId,
  currentUserId,
  canPost,
  messages,
  events,
}: DisputeThreadProps) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const timeline = useMemo(() => {
    const normalizedMessages = messages.map((message) => ({
      kind: "message" as const,
      id: message.id,
      createdAt: message.createdAt,
      message,
    }));
    const normalizedEvents = events.map((event) => ({
      kind: "event" as const,
      id: event.id,
      createdAt: event.createdAt,
      event,
    }));
    return [...normalizedEvents, ...normalizedMessages].sort(
      (a, b) => itemTimestamp(a.createdAt) - itemTimestamp(b.createdAt)
    );
  }, [events, messages]);

  const sendMessage = async () => {
    if (!canPost || submitting) return;
    const message = draft.trim();
    if (message.length < 2) {
      setError("Message must be at least 2 characters.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/disputes/${disputeId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Unable to send message.");
        setSubmitting(false);
        return;
      }
      setDraft("");
      router.refresh();
    } catch {
      setError("Unable to send message.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white dark:bg-[#111A42] p-6 shadow-sm">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h3 className="font-headline text-2xl font-bold tracking-tight md:text-lg">
            Dispute Timeline
          </h3>
          <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
            Immutable log of case updates and party messages.
          </p>
        </div>
      </div>

      <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-2xl bg-[#F8FAF3] dark:bg-[#050813] p-3">
        {timeline.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#C4C9AF] dark:border-[#2A3550]/30 p-3 text-xs text-[#747963] dark:text-[#8B97B5]">
            No thread activity yet.
          </div>
        ) : (
          timeline.map((item) =>
            item.kind === "event" ? (
              <div
                key={`event-${item.id}`}
                className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#006C52]">
                    {item.event.title}
                  </p>
                  <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                    {formatStamp(item.event.createdAt)}
                  </span>
                </div>
                {item.event.detail ? (
                  <p className="mt-1 text-xs text-[#444935] dark:text-[#9EA8CC]">
                    {item.event.detail}
                  </p>
                ) : null}
              </div>
            ) : (
              <div
                key={`message-${item.id}`}
                className={`rounded-xl p-3 ${
                  item.message.author.id === currentUserId
                    ? "bg-[#C8F542]/30"
                    : "bg-white dark:bg-[#111A42]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#191C18] dark:text-[#EFF2EB]">
                    {item.message.author.name || item.message.author.email || item.message.authorRole}
                  </p>
                  <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                    {formatStamp(item.message.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[#191C18] dark:text-[#EFF2EB]">
                  {item.message.message}
                </p>
              </div>
            )
          )
        )}
      </div>

      {canPost ? (
        <div className="mt-4 space-y-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-[88px] w-full resize-y rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/40 bg-white dark:bg-[#111A42] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
            placeholder="Write a case message..."
            maxLength={2000}
          />
          {error ? (
            <p className="rounded-lg border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={sendMessage}
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] px-5 py-2.5 text-sm font-bold text-[#566E00] transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SendHorizontal className="h-4 w-4" />
            )}
            Send Message
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#747963] dark:text-[#8B97B5]">
          Thread is locked for this dispute state.
        </p>
      )}
    </section>
  );
}
