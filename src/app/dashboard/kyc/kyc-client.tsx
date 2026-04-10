"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck } from "lucide-react";

type KycStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";
type KycDocumentType = "NIN" | "PASSPORT" | "DRIVERS_LICENSE" | "VOTER_ID";

interface KycSession {
  sessionId: string;
  status: string;
  provider: string;
  iframeUrl: string | null;
  reference: string | null;
}

const DOC_OPTIONS: Array<{ label: string; value: KycDocumentType }> = [
  { label: "National Identity Number (NIN)", value: "NIN" },
  { label: "International Passport", value: "PASSPORT" },
  { label: "Driver's License", value: "DRIVERS_LICENSE" },
  { label: "Voter ID", value: "VOTER_ID" },
];

export function KycClient() {
  const [status, setStatus] = useState<KycStatus>("NONE");
  const [session, setSession] = useState<KycSession | null>(null);
  const [bvn, setBvn] = useState("");
  const [documentType, setDocumentType] = useState<KycDocumentType>("NIN");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/kyc/session", { method: "GET" });
        const payload = await res.json();
        if (res.ok) {
          setStatus(payload.kycStatus);
          setSession(payload.session);
        }
      } finally {
        setInitialLoading(false);
      }
    };
    void load();
  }, []);

  const startKyc = async () => {
    setError("");
    setMessage("");
    if (!/^\d{11}$/.test(bvn.trim())) {
      setError("Enter a valid 11-digit BVN.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/kyc/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bvn: bvn.trim(),
          documentType,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "Unable to start KYC session.");
      } else {
        setStatus(payload.kycStatus);
        setSession(payload.session);
        setMessage(payload.message || "KYC session started.");
      }
    } catch {
      setError("Unable to start KYC session.");
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#006C52]" />
      </div>
    );
  }

  if (status === "VERIFIED") {
    return (
      <div className="rounded-2xl border border-[#006C52]/20 bg-[#73FCCF]/30 p-6 text-[#00513D]">
        <div className="mb-2 flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="h-5 w-5" />
          KYC Verified
        </div>
        <p>You are cleared to create and fund escrows.</p>
        <Link href="/dashboard/escrows/new" className="mt-4 inline-block underline">
          Continue to escrow creation
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#C4C9AF] bg-white p-6">
        <h1 className="text-2xl font-bold text-[#191C18]">Identity Verification</h1>
        <p className="mt-2 text-sm text-[#444935]">
          Complete document, BVN, and liveness verification inside SureDeal before creating escrows.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-semibold text-[#444935]">BVN</span>
            <input
              className="w-full rounded-xl border border-[#C4C9AF] px-4 py-3"
              value={bvn}
              onChange={(e) => setBvn(e.target.value)}
              placeholder="11-digit BVN"
              inputMode="numeric"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-semibold text-[#444935]">Document Type</span>
            <select
              className="w-full rounded-xl border border-[#C4C9AF] px-4 py-3"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as KycDocumentType)}
            >
              {DOC_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={startKyc}
          disabled={loading}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-6 py-3 font-bold text-[#3B4D00]"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Start In-App KYC
        </button>

        {message ? <p className="mt-3 text-sm text-[#007431]">{message}</p> : null}
        {error ? <p className="mt-3 text-sm text-[#93000A]">{error}</p> : null}
      </div>

      {session?.iframeUrl ? (
        <div className="rounded-2xl border border-[#C4C9AF] bg-white p-4">
          <p className="mb-3 text-xs text-[#444935]">
            Session: <span className="font-mono">{session.sessionId}</span> | Provider:{" "}
            <span className="font-semibold">{session.provider}</span>
          </p>
          <iframe
            title="KYC Verification"
            src={session.iframeUrl}
            className="h-[480px] w-full rounded-xl border border-[#E1E3DD]"
          />
        </div>
      ) : null}
    </div>
  );
}
