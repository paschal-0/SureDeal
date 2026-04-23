"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Paperclip, SendHorizontal, ShieldCheck, ShieldX } from "lucide-react";

type ThreadAttachment = {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  moderationStatus: "PENDING" | "APPROVED" | "REJECTED";
  moderationReason: string | null;
  uploadedById: string;
  createdAt: string | Date;
  downloadUrl: string;
};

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
  attachments: ThreadAttachment[];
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
    | "REOPENED"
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

type ThreadParticipant = {
  userId: string;
  role: "BUYER" | "SELLER" | "ADMIN";
  name: string | null;
  email: string | null;
  unreadCount: number;
  isOnline: boolean;
  isTyping: boolean;
  dueAt: string | Date | null;
  dueInSeconds: number | null;
};

type ThreadSnapshot = {
  dispute: {
    id: string;
    escrowId: string;
    escrowTitle: string;
    status: string;
    canPost: boolean;
    firstResponseDueAt: string | Date | null;
    evidenceDueAt: string | Date | null;
    resolutionDueAt: string | Date | null;
    assignedAdminId: string | null;
  };
  messages: ThreadMessage[];
  events: ThreadEvent[];
  participants: ThreadParticipant[];
  unreadCount: number;
  version: string;
};

type TimelineItem =
  | {
      kind: "event";
      id: string;
      createdAt: string | Date;
      event: ThreadEvent;
    }
  | {
      kind: "message";
      id: string;
      createdAt: string | Date;
      message: ThreadMessage;
    };

interface DisputeThreadProps {
  disputeId: string;
  currentUserId: string;
  viewerIsAdmin: boolean;
  initialThread: ThreadSnapshot;
}

function itemTimestamp(value: string | Date) {
  return new Date(value).getTime();
}

function formatStamp(value: string | Date) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function actorName(message: ThreadMessage) {
  return message.author.name || message.author.email || message.authorRole;
}

function dueLabel(dueAt: string | Date | null, nowMs: number) {
  if (!dueAt) return "No SLA";
  const diffSeconds = Math.floor((new Date(dueAt).getTime() - nowMs) / 1000);
  const abs = Math.abs(diffSeconds);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);

  if (diffSeconds <= 0) {
    return `${hours}h ${minutes}m overdue`;
  }

  return `${hours}h ${minutes}m left`;
}

function dueToneClass(dueAt: string | Date | null, nowMs: number) {
  if (!dueAt) return "text-[#747963] dark:text-[#8B97B5]";
  const diffSeconds = Math.floor((new Date(dueAt).getTime() - nowMs) / 1000);
  if (diffSeconds <= 0) return "text-[#BA1A1A]";
  if (diffSeconds <= 4 * 60 * 60) return "text-[#BA1A1A]";
  return "text-[#006C52]";
}

export function DisputeThreadClient({
  disputeId,
  currentUserId,
  viewerIsAdmin,
  initialThread,
}: DisputeThreadProps) {
  const [thread, setThread] = useState<ThreadSnapshot>(initialThread);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [composerAttachments, setComposerAttachments] = useState<ThreadAttachment[]>([]);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reopenNote, setReopenNote] = useState("");
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshThread = useCallback(async () => {
    const response = await fetch(`/api/disputes/${disputeId}/messages`, {
      method: "GET",
      cache: "no-store",
    });
    if (!response.ok) return;
    const payload = (await response.json()) as ThreadSnapshot;
    setThread(payload);
  }, [disputeId]);

  const postPresence = useCallback(
    async (typing: boolean) => {
      await fetch(`/api/disputes/${disputeId}/presence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typing }),
      }).catch(() => undefined);
    },
    [disputeId]
  );

  const markRead = useCallback(async () => {
    const response = await fetch(`/api/disputes/${disputeId}/messages/read`, {
      method: "POST",
    }).catch(() => undefined);
    if (!response?.ok) return;
    setThread((previous) => ({
      ...previous,
      unreadCount: 0,
      participants: previous.participants.map((participant) =>
        participant.userId === currentUserId
          ? {
              ...participant,
              unreadCount: 0,
            }
          : participant
      ),
    }));
  }, [currentUserId, disputeId]);

  useEffect(() => {
    if (thread.unreadCount > 0) {
      void markRead();
    }
  }, [markRead, thread.unreadCount, thread.version]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void postPresence(false);
    const heartbeat = setInterval(() => {
      void postPresence(false);
    }, 20_000);
    return () => {
      clearInterval(heartbeat);
      void postPresence(false);
    };
  }, [postPresence]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void postPresence(draft.trim().length > 0);
    }, 350);
    return () => clearTimeout(timer);
  }, [draft, postPresence]);

  useEffect(() => {
    const stream = new EventSource(`/api/disputes/${disputeId}/stream`);

    const handleUpdate = (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data) as ThreadSnapshot;
        setThread(payload);
      } catch {
        return;
      }
    };

    stream.addEventListener("thread:update", handleUpdate as EventListener);
    stream.onerror = () => undefined;

    return () => {
      stream.removeEventListener("thread:update", handleUpdate as EventListener);
      stream.close();
    };
  }, [disputeId]);

  const timeline = useMemo<TimelineItem[]>(() => {
    const normalizedMessages: TimelineItem[] = thread.messages.map((message) => ({
      kind: "message",
      id: message.id,
      createdAt: message.createdAt,
      message,
    }));
    const normalizedEvents: TimelineItem[] = thread.events.map((event) => ({
      kind: "event",
      id: event.id,
      createdAt: event.createdAt,
      event,
    }));

    return [...normalizedEvents, ...normalizedMessages].sort(
      (a, b) => itemTimestamp(a.createdAt) - itemTimestamp(b.createdAt)
    );
  }, [thread.events, thread.messages]);

  const sendMessage = async () => {
    if (!thread.dispute.canPost || submitting) return;
    const message = draft.trim();
    if (message.length < 2 && composerAttachments.length === 0) {
      setError("Type at least 2 characters or attach a file.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/disputes/${disputeId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message.length > 0 ? message : "[Attachment only]",
          attachmentIds: composerAttachments.map((item) => item.id),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Unable to send message.");
        setSubmitting(false);
        return;
      }

      setDraft("");
      setComposerAttachments([]);
      await refreshThread();
    } catch {
      setError("Unable to send message.");
    } finally {
      setSubmitting(false);
    }
  };

  const uploadAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError("");
    try {
      const uploaded: ThreadAttachment[] = [];
      for (const file of Array.from(files)) {
        const payload = new FormData();
        payload.append("file", file);
        const response = await fetch(`/api/disputes/${disputeId}/messages/attachments`, {
          method: "POST",
          body: payload,
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          setError(body.error || `Failed to upload ${file.name}`);
          continue;
        }
        uploaded.push(body.attachment as ThreadAttachment);
      }

      if (uploaded.length > 0) {
        setComposerAttachments((previous) => [...previous, ...uploaded]);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch {
      setError("Failed to upload attachments.");
    } finally {
      setUploading(false);
    }
  };

  const moderateAttachment = async (
    attachmentId: string,
    status: "APPROVED" | "REJECTED"
  ) => {
    setModeratingId(attachmentId);
    setError("");
    try {
      const reason =
        status === "REJECTED"
          ? window.prompt("Reason for rejection (min 8 chars):", "") || ""
          : "";
      if (status === "REJECTED" && reason.trim().length < 8) {
        setError("Rejection reason must be at least 8 characters.");
        return;
      }

      const response = await fetch(
        `/api/admin/disputes/${disputeId}/attachments/${attachmentId}/moderation`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status,
            reason: reason.trim() || undefined,
          }),
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to moderate attachment.");
        return;
      }

      await refreshThread();
    } catch {
      setError("Failed to moderate attachment.");
    } finally {
      setModeratingId(null);
    }
  };

  const reopenDispute = async () => {
    if (!viewerIsAdmin || reopening) return;
    if (reopenNote.trim().length < 12) {
      setError("Reopen note must be at least 12 characters.");
      return;
    }

    setReopening(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/reopen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: reopenNote.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to reopen dispute.");
        return;
      }
      setReopenNote("");
      await refreshThread();
    } catch {
      setError("Failed to reopen dispute.");
    } finally {
      setReopening(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm dark:bg-[#111A42]">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h3 className="font-headline text-lg font-bold tracking-tight sm:text-xl md:text-2xl">
            Dispute Timeline
          </h3>
          <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
            Realtime thread with evidence attachments, presence, and SLA indicators.
          </p>
        </div>
        <span className="rounded-full bg-[#E7E9E2] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#444935] dark:bg-[#0B1227] dark:text-[#9EA8CC]">
          {thread.dispute.status.replaceAll("_", " ")}
        </span>
      </div>

      <div className="mb-4 grid gap-2 rounded-2xl bg-[#F8FAF3] p-3 dark:bg-[#050813]">
        {thread.participants.map((participant) => (
          <div
            key={participant.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C4C9AF] bg-white px-3 py-2 text-xs dark:border-[#2A3550]/30 dark:bg-[#111A42]"
          >
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">
                {participant.name || participant.email || participant.role}
              </span>
              <span className="rounded-full bg-[#E7E9E2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#747963] dark:bg-[#0B1227] dark:text-[#8B97B5]">
                {participant.role}
              </span>
              {participant.isTyping ? (
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#006C52]">
                  typing...
                </span>
              ) : null}
              {!participant.isTyping && participant.isOnline ? (
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#006C52]">
                  online
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <span className={`font-mono text-[10px] ${dueToneClass(participant.dueAt, nowMs)}`}>
                {dueLabel(participant.dueAt, nowMs)}
              </span>
              {participant.unreadCount > 0 ? (
                <span className="rounded-full bg-[#C8F542] px-2 py-0.5 text-[10px] font-bold text-[#566E00]">
                  {participant.unreadCount} unread
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-2xl bg-[#F8FAF3] p-3 dark:bg-[#050813]">
        {timeline.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#C4C9AF] p-3 text-xs text-[#747963] dark:border-[#2A3550]/30 dark:text-[#8B97B5]">
            No thread activity yet.
          </div>
        ) : (
          timeline.map((item) =>
            item.kind === "event" ? (
              <div
                key={`event-${item.id}`}
                className="rounded-xl border border-[#C4C9AF] bg-white p-3 dark:border-[#2A3550]/30 dark:bg-[#111A42]"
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
                    {actorName(item.message)}
                  </p>
                  <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                    {formatStamp(item.message.createdAt)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-[#191C18] dark:text-[#EFF2EB]">
                  {item.message.message}
                </p>

                {item.message.attachments.length > 0 ? (
                  <div className="mt-2 space-y-2">
                    {item.message.attachments.map((attachment) => (
                      <div
                        key={attachment.id}
                        className="rounded-lg border border-[#C4C9AF] bg-[#F8FAF3] p-2 text-xs dark:border-[#2A3550]/40 dark:bg-[#050813]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <a
                            href={attachment.downloadUrl}
                            className="truncate font-semibold text-[#00513D] hover:underline dark:text-[#73FCCF]"
                          >
                            {attachment.fileName}
                          </a>
                          <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {formatFileSize(attachment.fileSize)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              attachment.moderationStatus === "APPROVED"
                                ? "bg-[#85FB9A]/40 text-[#007431]"
                                : attachment.moderationStatus === "REJECTED"
                                  ? "bg-[#FFDAD6] text-[#93000A]"
                                  : "bg-[#E7E9E2] text-[#444935] dark:bg-[#0B1227] dark:text-[#9EA8CC]"
                            }`}
                          >
                            {attachment.moderationStatus}
                          </span>
                          <span className="text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {attachment.fileType}
                          </span>
                        </div>
                        {attachment.moderationReason ? (
                          <p className="mt-1 text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {attachment.moderationReason}
                          </p>
                        ) : null}

                        {viewerIsAdmin && attachment.moderationStatus === "PENDING" ? (
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => void moderateAttachment(attachment.id, "APPROVED")}
                              disabled={moderatingId === attachment.id}
                              className="inline-flex items-center gap-1 rounded-full bg-[#85FB9A]/35 px-3 py-1 text-[10px] font-bold text-[#007431] disabled:opacity-60"
                            >
                              {moderatingId === attachment.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <ShieldCheck className="h-3 w-3" />
                              )}
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void moderateAttachment(attachment.id, "REJECTED")}
                              disabled={moderatingId === attachment.id}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-3 py-1 text-[10px] font-bold text-[#93000A] disabled:opacity-60"
                            >
                              <ShieldX className="h-3 w-3" />
                              Reject
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          )
        )}
      </div>

      {thread.dispute.canPost ? (
        <div className="mt-4 space-y-2">
          {composerAttachments.length > 0 ? (
            <div className="flex flex-wrap gap-2 rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] p-2 dark:border-[#2A3550]/40 dark:bg-[#050813]">
              {composerAttachments.map((attachment) => (
                <a
                  key={attachment.id}
                  href={attachment.downloadUrl}
                  className="rounded-full bg-white px-3 py-1 text-[10px] font-semibold text-[#444935] hover:underline dark:bg-[#111A42] dark:text-[#EFF2EB]"
                >
                  {attachment.fileName}
                </a>
              ))}
            </div>
          ) : null}

          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-[88px] w-full resize-y rounded-xl border border-[#C4C9AF] bg-white p-3 text-sm text-[#191C18] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542] dark:border-[#2A3550]/40 dark:bg-[#111A42] dark:text-[#EFF2EB]"
            placeholder="Write a case message..."
            maxLength={2000}
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => void uploadAttachments(event.target.files)}
            />
            <button
              type="button"
              disabled={uploading || submitting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-full border border-[#C4C9AF] px-4 py-2 text-xs font-bold text-[#444935] transition-colors hover:bg-[#F2F4ED] disabled:opacity-60 dark:border-[#2A3550]/40 dark:text-[#9EA8CC] dark:hover:bg-[#0B1227]"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
              Attach Files
            </button>

            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={submitting || uploading}
              className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-5 py-2.5 text-sm font-bold text-[#566E00] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <SendHorizontal className="h-4 w-4" />
              )}
              Send Message
            </button>
          </div>
        </div>
      ) : viewerIsAdmin ? (
        <div className="mt-4 space-y-2 rounded-2xl border border-dashed border-[#C4C9AF] bg-[#F8FAF3] p-3 dark:border-[#2A3550] dark:bg-[#050813]">
          <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">
            Thread is read-only after resolution. Reopen to allow new messages.
          </p>
          <textarea
            value={reopenNote}
            onChange={(event) => setReopenNote(event.target.value)}
            className="min-h-[72px] w-full resize-y rounded-xl border border-[#C4C9AF] bg-white p-3 text-sm text-[#191C18] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542] dark:border-[#2A3550]/40 dark:bg-[#111A42] dark:text-[#EFF2EB]"
            placeholder="Reason for reopening dispute"
            maxLength={5000}
          />
          <button
            type="button"
            onClick={() => void reopenDispute()}
            disabled={reopening}
            className="inline-flex items-center gap-2 rounded-full bg-[#191C18] px-4 py-2 text-xs font-bold uppercase tracking-[0.1em] text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {reopening ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Reopen Dispute
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-[#747963] dark:text-[#8B97B5]">
          Thread is locked for this dispute state.
        </p>
      )}

      {error ? (
        <p className="mt-3 rounded-lg border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
