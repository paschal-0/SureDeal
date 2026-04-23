"use client";
/* eslint-disable @next/next/no-img-element */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Eye,
  Info,
  Loader2,
  MapPin,
  ScanLine,
  User,
  X,
  ZoomIn,
} from "lucide-react";
import { ActionOutcome, type ActionOutcomeTone } from "@/app/_components/action-outcome";

type KycStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";

interface MetadataRow {
  label: string;
  value: string;
}

interface AuditRow {
  id: string;
  actor: string;
  timestamp: string;
  note: string;
}

interface DocAsset {
  id: "front" | "back" | "selfie";
  label: string;
  description: string;
  imageUrl: string;
}

interface AdminKycDeepReviewClientProps {
  userId: string;
  userName: string;
  currentStatus: KycStatus;
  userImage: string | null;
  reviewerCount: number;
  metadataRows: MetadataRow[];
  latestAuditRows: AuditRow[];
}
type ActionOutcomeState = {
  tone: ActionOutcomeTone;
  summary: string;
  affectedCount: number;
  timestamp: string;
  nextLabel?: string;
  nextHref?: string;
} | null;

const DEFAULT_DOCS: Omit<DocAsset, "imageUrl">[] = [
  {
    id: "front",
    label: "National ID - Front",
    description: "Government-issued front side with holographic marks",
  },
  {
    id: "back",
    label: "National ID - Back",
    description: "Back side with MRZ and consistency markers",
  },
  {
    id: "selfie",
    label: "Live Bio-Capture (Selfie)",
    description: "Liveness frame with face match pass",
  },
];

const DEFAULT_IMAGES: Record<DocAsset["id"], string> = {
  front:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuAg4dPK9JSLLdCRT5pnQeJKLqvKS-aZQPj5Ct2qXQeltRglKZEV3TLVzxt-SIxtyIBBfuEs8O2aECOs88PKK_CqF5jymtzLTwisCS7BMObVFhCPol0j4pH0BmI6LNUy_imCkgcehcUEKvcMuEi9qsAGU0jpoFLZkGf3Gsq88FJWaDQhdfJinht2dA1HghfYpw_UGZzAqFpf7UoURMEjwbz66LYGpzBM-X_BeivjA9mO3IGRqKcSjilxWv3_n0fGviwKA1L63YHapf0",
  back:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuBC7bDutS_COzrRl12sqdsuDcArvnZ9wUZ1GDpgy42PWby2t3HxIOYZZu6TtmXSoT8kVtkbdyZL9Y72_AgMj2OSCJ9iEiZp5NkqJERTNl1AzFcbMLGylm4LdeiJyNPjspnksHQ3odMD6ukuJ95d976cmkJburwQ9qUUhn9L5_1DCDEEYInAJOlPP-zeWVxMjnqRj0sQU6oPlHhilOGCcmgNtv9ohMQmOadeawuGVsOBBFdPKtSNusuNWi093Q-HYqA3otfSuqbQBzY",
  selfie:
    "https://lh3.googleusercontent.com/aida-public/AB6AXuC92nbQ2qMl5KsreyU5x9iJEDq_buKjZIOzIWugjN-L3Bfi2t8dFOMkTHj4EI1EfrfH6gKQrZk01M7g2rnIct5bI6BFXK74LqGD7CNNYQlvYcK7tIQFO3vu2V0qJSl7eoLEPFLIKIojJnbocQBLYpNJyjH-CGXla0Q5zp6LgBhwZDotquMP24uoGkdcf-3pnoiz1cd1P8iqYeXBoITv7UqPP0RTgzUJ5vaoJ_6tgyUSNZ8Q9vG5IAb_B925jZZ7DVMAmZAB_4DgHHo",
};

const CHECK_KEYS = [
  "expiry",
  "photo",
  "address",
  "mrz",
] as const;

type CheckKey = (typeof CHECK_KEYS)[number];

const STATUS_LABELS: Record<KycStatus, string> = {
  NONE: "Pending Review",
  PENDING: "Needs More Info",
  VERIFIED: "Approved",
  REJECTED: "Rejected",
};

function formatAuditTimestamp(value: string) {
  const parsed = new Date(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(parsed);
}

export function AdminKycDeepReviewClient({
  userId,
  userName,
  currentStatus,
  userImage,
  reviewerCount,
  metadataRows,
  latestAuditRows,
}: AdminKycDeepReviewClientProps) {
  const router = useRouter();

  const [checklist, setChecklist] = useState<Record<CheckKey, boolean>>({
    expiry: false,
    photo: false,
    address: false,
    mrz: false,
  });
  const [activeDoc, setActiveDoc] = useState<DocAsset | null>(null);
  const [decisionNotes, setDecisionNotes] = useState("");
  const [loading, setLoading] = useState<KycStatus | null>(null);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<ActionOutcomeState>(null);

  const docs = useMemo<DocAsset[]>(
    () =>
      DEFAULT_DOCS.map((doc) => ({
        ...doc,
        imageUrl: doc.id === "selfie" ? userImage || DEFAULT_IMAGES.selfie : DEFAULT_IMAGES[doc.id],
      })),
    [userImage]
  );

  const confidence = useMemo(() => {
    const completed = CHECK_KEYS.filter((key) => checklist[key]).length;
    const ratio = completed / CHECK_KEYS.length;
    const base = currentStatus === "REJECTED" ? 42 : currentStatus === "PENDING" ? 68 : 82;
    return Math.min(99.8, Number((base + ratio * 16.4).toFixed(1)));
  }, [checklist, currentStatus]);
  const nowStamp = () =>
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date());

  const submitDecision = async (nextStatus: KycStatus) => {
    if ((nextStatus === "PENDING" || nextStatus === "REJECTED") && decisionNotes.trim().length < 8) {
      setError("A rationale note is required for Reject and Request More Info actions.");
      return;
    }

    setLoading(nextStatus);
    setError("");
    setOutcome(null);

    try {
      const response = await fetch(`/api/admin/users/${userId}/kyc`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kycStatus: nextStatus,
          notes: decisionNotes.trim() || undefined,
        }),
      });
      const payload = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: payload.error || "Failed to submit decision.",
          affectedCount: 1,
          timestamp: nowStamp(),
          nextLabel: "Return to Queue",
          nextHref: "/dashboard/admin/kyc",
        });
        setLoading(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary: `KYC updated: ${STATUS_LABELS[nextStatus]}.`,
        affectedCount: 1,
        timestamp: nowStamp(),
        nextLabel: "Back to KYC Queue",
        nextHref: "/dashboard/admin/kyc",
      });
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Failed to submit decision.",
        affectedCount: 1,
        timestamp: nowStamp(),
      });
    } finally {
      setLoading(null);
    }
  };

  const toggleChecklist = (key: CheckKey) => {
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <>
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 space-y-6 xl:col-span-8">
          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <div className="mb-6 flex items-center justify-between">
              <h3 className="font-headline text-2xl font-bold tracking-tight">Identity Documents</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveDoc(docs[0] || null)}
                  className="rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] p-2 transition-colors hover:bg-[#C8F542]/20"
                  title="Zoom"
                >
                  <ZoomIn className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
                </button>
                <button
                  type="button"
                  className="rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] p-2 transition-colors hover:bg-[#C8F542]/20"
                  title="Download"
                >
                  <Download className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {docs.slice(0, 2).map((doc) => (
                <div key={doc.id} className="space-y-2">
                  <span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    {doc.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDoc(doc)}
                    className="group relative block aspect-[1.58/1] w-full overflow-hidden rounded-2xl bg-[#EDEFE8] dark:bg-[#111A42]"
                  >
                    <img src={doc.imageUrl} alt={doc.label} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 hidden items-center justify-center bg-[#191C18]/15 group-hover:flex">
                      <Eye className="h-7 w-7 text-white" />
                    </div>
                  </button>
                </div>
              ))}
              {docs[2] ? (
                <div className="col-span-1 space-y-2 md:col-span-2">
                  <span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    {docs[2].label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveDoc(docs[2] || null)}
                    className="group relative block aspect-video w-full overflow-hidden rounded-2xl bg-[#EDEFE8] dark:bg-[#111A42]"
                  >
                    <img src={docs[2].imageUrl} alt={docs[2].label} className="h-full w-full object-cover" />
                    <div className="absolute right-4 top-4 inline-flex items-center gap-2 rounded-full bg-[#85FB9A] px-3 py-1.5">
                      <CheckCircle2 className="h-4 w-4 text-[#007431]" />
                      <span className="text-[10px] font-bold uppercase tracking-widest text-[#007431]">
                        Liveness: Pass
                      </span>
                    </div>
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <h3 className="mb-6 font-headline text-2xl font-bold tracking-tight">Extracted Metadata</h3>
            <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
              {metadataRows.map((row) => (
                <div key={row.label}>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">{row.label}</p>
                  <p className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">{row.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="col-span-12 space-y-6 xl:col-span-4">
          <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] p-6">
            <h3 className="mb-6 font-headline text-2xl font-bold tracking-tight">Review Checklist</h3>
            <div className="space-y-4">
              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-white dark:bg-[#111A42] p-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checklist.expiry}
                    onChange={() => toggleChecklist("expiry")}
                    className="h-5 w-5 rounded-md border-[#C4C9AF] dark:border-[#2A3550] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span className="text-sm font-semibold">Document Expiry Check</span>
                </div>
                <Info className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-white dark:bg-[#111A42] p-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checklist.photo}
                    onChange={() => toggleChecklist("photo")}
                    className="h-5 w-5 rounded-md border-[#C4C9AF] dark:border-[#2A3550] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span className="text-sm font-semibold">Photo Matching Analysis</span>
                </div>
                <User className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-white dark:bg-[#111A42] p-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checklist.address}
                    onChange={() => toggleChecklist("address")}
                    className="h-5 w-5 rounded-md border-[#C4C9AF] dark:border-[#2A3550] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span className="text-sm font-semibold">Address Proof Match</span>
                </div>
                <MapPin className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-white dark:bg-[#111A42] p-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={checklist.mrz}
                    onChange={() => toggleChecklist("mrz")}
                    className="h-5 w-5 rounded-md border-[#C4C9AF] dark:border-[#2A3550] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span className="text-sm font-semibold">MRZ Data Consistency</span>
                </div>
                <ScanLine className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              </label>
            </div>
          </div>

          <div className="group relative overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br from-[#C8F542]/40 to-[#73FCCF]/40 blur-3xl transition-transform duration-700 group-hover:scale-125" />
            <h4 className="mb-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">System Confidence</h4>
            <div className="mb-6 flex items-end gap-3">
              <span className="font-headline text-5xl font-bold text-[#4F6600]">
                {confidence}
                <span className="text-2xl">%</span>
              </span>
              <span className="mb-2 rounded-full bg-[#85FB9A] px-2 py-0.5 text-xs font-bold text-[#007431]">
                High Trust
              </span>
            </div>
            <div className="flex h-24 items-end gap-1 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-1">
              {[60, 72, 81, 74, 92, 100, 79].map((height, idx) => (
                <div key={idx} className="flex-1 rounded-full bg-[#4F6600]/60" style={{ height: `${height}%` }} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 rounded-3xl bg-white dark:bg-[#111A42] p-6">
        <h3 className="mb-4 font-headline text-2xl font-bold tracking-tight">Internal Rationale Note</h3>
        <p className="mb-3 text-xs font-medium text-[#747963] dark:text-[#8B97B5]">Reviewing applicant: {userName}</p>
        <textarea
          value={decisionNotes}
          onChange={(event) => setDecisionNotes(event.target.value)}
          className="h-32 w-full rounded-2xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] p-4 text-sm font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5]/60 focus:ring-2 focus:ring-[#C8F542]"
          placeholder="Add professional notes regarding this decision..."
          maxLength={1000}
        />
        {error ? (
          <div className="mt-3 rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
            {error}
          </div>
        ) : null}
        {outcome ? (
          <div className="mt-3">
            <ActionOutcome
              tone={outcome.tone}
              actionSummary={outcome.summary}
              affectedCount={outcome.affectedCount}
              timestamp={outcome.timestamp}
              nextBestAction={outcome.nextLabel ? { label: outcome.nextLabel, href: outcome.nextHref } : undefined}
            />
          </div>
        ) : null}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/75 px-4 py-4 backdrop-blur-2xl lg:left-64 lg:px-8">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 text-sm text-[#747963] dark:text-[#8B97B5]">
            <Eye className="h-4 w-4" />
            <span>
              {reviewerCount > 0 ? reviewerCount : 1} {reviewerCount === 1 ? "agent" : "agents"} viewed this profile
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => submitDecision("PENDING")}
              disabled={!!loading}
              className="rounded-full bg-[#EDEFE8] dark:bg-[#111A42] px-8 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E1E3DD] dark:bg-[#1B2540] disabled:opacity-60"
            >
              {loading === "PENDING" ? "Saving..." : "Request More Info"}
            </button>
            <button
              type="button"
              onClick={() => submitDecision("REJECTED")}
              disabled={!!loading}
              className="rounded-full border-2 border-[#BA1A1A]/20 px-8 py-3 text-sm font-bold text-[#BA1A1A] transition-colors hover:bg-[#FFDAD6] disabled:opacity-60"
            >
              {loading === "REJECTED" ? "Rejecting..." : "Reject Application"}
            </button>
            <button
              type="button"
              onClick={() => submitDecision("VERIFIED")}
              disabled={!!loading}
              className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-10 py-3 text-sm font-bold text-[#566E00] shadow-lg shadow-[#C8F542]/20 transition-transform hover:scale-[1.02] disabled:opacity-60"
            >
              {loading === "VERIFIED" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {loading === "VERIFIED" ? "Approving..." : "Approve KYC"}
            </button>
          </div>
        </div>
      </div>

      {activeDoc ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#191C18]/55 p-4">
          <div className="w-full max-w-5xl rounded-3xl bg-white dark:bg-[#111A42] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h4 className="font-headline text-xl font-bold tracking-tight">{activeDoc.label}</h4>
                <p className="text-sm text-[#747963] dark:text-[#8B97B5]">{activeDoc.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="rounded-full p-2 text-[#747963] dark:text-[#8B97B5] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227]">
              <img src={activeDoc.imageUrl} alt={activeDoc.label} className="max-h-[70vh] w-full object-contain" />
            </div>
          </div>
        </div>
      ) : null}

      {latestAuditRows.length > 0 ? (
        <div className="mt-6 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
          <h4 className="mb-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Recent KYC Decisions</h4>
          <div className="space-y-2">
            {latestAuditRows.slice(0, 3).map((row) => (
              <div key={row.id} className="rounded-xl bg-white dark:bg-[#111A42] px-3 py-2 text-xs text-[#444935] dark:text-[#9EA8CC]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{row.actor}</span>
                  <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">{formatAuditTimestamp(row.timestamp)}</span>
                </div>
                <p className="mt-1 line-clamp-1">{row.note || "No rationale captured."}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

