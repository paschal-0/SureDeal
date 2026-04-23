"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Send } from "lucide-react";

interface EscrowNoteAuthor {
  id: string;
  name: string | null;
  email: string;
}

interface EscrowNote {
  id: string;
  content: string;
  createdAt: string | Date;
  author: EscrowNoteAuthor;
}

interface EscrowNotesProps {
  escrowId: string;
  currentUserId: string;
  notes: EscrowNote[];
}

function formatTimestamp(value: string | Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function EscrowNotes({ escrowId, currentUserId, notes }: EscrowNotesProps) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showComposer, setShowComposer] = useState(notes.length === 0);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length < 2) {
      setError("Note must be at least 2 characters.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/escrows/${escrowId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });
      const payload = await response.json();

      if (!response.ok) {
        setError(payload.error || "Failed to post note.");
        setLoading(false);
        return;
      }

      setContent("");
      setShowComposer(false);
      router.refresh();
    } catch {
      setError("Failed to post note.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-[32px] bg-white p-5 shadow-sm dark:bg-[#111A42] sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <h3 className="font-headline text-xl font-bold sm:text-2xl md:text-3xl">Internal Notes</h3>
        <button
          type="button"
          onClick={() => setShowComposer((prev) => !prev)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
          aria-label="Toggle note composer"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4">
        {notes.length === 0 ? (
          <div className="rounded-[24px] bg-[#F2F4ED] dark:bg-[#0B1227] p-4 text-sm text-[#747963] dark:text-[#8B97B5]">
            No internal notes yet.
          </div>
        ) : (
          notes.slice(0, 4).map((note) => {
            const mine = note.author.id === currentUserId;
            return (
              <div key={note.id} className="rounded-[24px] bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                <p className="text-sm italic leading-relaxed text-[#444935] dark:text-[#9EA8CC]">{note.content}</p>
                <div className="mt-2 font-label text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                  {mine ? "You" : note.author.name || note.author.email} - {formatTimestamp(note.createdAt)}
                </div>
              </div>
            );
          })
        )}
      </div>

      {showComposer ? (
        <form onSubmit={submit} className="mt-5 space-y-3">
          <textarea
            className="min-h-[92px] w-full resize-y rounded-[20px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-4 py-3 text-sm text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-2 focus:ring-[#C8F542]"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Add a note for this deal..."
            maxLength={2000}
            disabled={loading}
          />
          {error ? (
            <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-3 text-xs text-[#93000A]">
              {error}
            </div>
          ) : null}
          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C8F542] px-4 py-2 text-xs font-bold text-[#566E00] transition-all disabled:opacity-70"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Post Note
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

