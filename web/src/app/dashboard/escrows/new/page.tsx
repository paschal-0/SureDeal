"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  CircleAlert,
  Handshake,
  Home,
  Info,
  Loader2,
  Menu,
  Search,
  Settings,
  ShieldCheck,
} from "lucide-react";

const categoryOptions = [
  { value: "PRODUCT", label: "Physical Goods" },
  { value: "SERVICE", label: "Professional Services" },
  { value: "VEHICLE", label: "Vehicles" },
  { value: "PROPERTY", label: "Real Estate" },
  { value: "DIGITAL_GOODS", label: "Digital Assets" },
  { value: "OTHER", label: "Other" },
] as const;

const inputBaseClass =
  "w-full rounded-full border-none bg-[#EDEFE8] dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-2 focus:ring-[#C8F542]";

const ESCROW_DRAFT_STORAGE_KEY = "suredeal_new_escrow_draft_v2";
const ESCROW_DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

function toIsoStartOfDay(dateValue: string) {
  const parsed = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

function estimateEscrowFeeNgn(amountNgn: number) {
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) return 0;
  if (amountNgn <= 50000) return Math.max(amountNgn * 0.025, 250);
  if (amountNgn <= 500000) return amountNgn * 0.02;
  return amountNgn * 0.015;
}

function formatNaira(amountNgn: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
  }).format(amountNgn);
}

export default function NewEscrowPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "DIGITAL_GOODS",
    initiatorRole: "BUYER",
    counterpartyEmail: "",
    amount: "",
    inspectionPeriod: 5,
    deliveryDeadline: "",
  });
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [kycLoading, setKycLoading] = useState(true);
  const [verifyMessage, setVerifyMessage] = useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [draftMessage, setDraftMessage] = useState("");

  const amountValue = Number.parseFloat(form.amount);
  const canSubmit =
    form.title.trim().length >= 3 &&
    form.counterpartyEmail.trim().length > 3 &&
    Number.isFinite(amountValue) &&
    amountValue >= 500 &&
    kycStatus === "VERIFIED";
  const estimatedFeeNgn = useMemo(
    () => estimateEscrowFeeNgn(Number.isFinite(amountValue) ? amountValue : 0),
    [amountValue]
  );
  const estimatedTotalPayableNgn = useMemo(
    () => (Number.isFinite(amountValue) ? amountValue : 0) + estimatedFeeNgn,
    [amountValue, estimatedFeeNgn]
  );

  useEffect(() => {
    const raw = window.sessionStorage.getItem(ESCROW_DRAFT_STORAGE_KEY);
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as {
        savedAt?: string;
        form?: Partial<typeof form>;
      };
      const savedAtMs =
        typeof parsed.savedAt === "string" ? Date.parse(parsed.savedAt) : Number.NaN;
      if (
        !Number.isFinite(savedAtMs) ||
        Date.now() - savedAtMs > ESCROW_DRAFT_TTL_MS
      ) {
        window.sessionStorage.removeItem(ESCROW_DRAFT_STORAGE_KEY);
        setDraftMessage("Previous draft expired and was cleared.");
        return;
      }
      if (parsed.form) {
        setForm((prev) => ({ ...prev, ...parsed.form }));
        setDraftMessage("Loaded saved draft.");
      }
    } catch {
      // Ignore malformed draft payloads.
    }
  }, []);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const response = await fetch("/api/users/me");
        const payload = await response.json();
        if (response.ok) {
          setKycStatus(payload.user?.kycStatus || null);
        }
      } finally {
        setKycLoading(false);
      }
    };
    void loadUser();
  }, []);

  const handleSaveDraft = () => {
    const payload = {
      form,
      savedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(ESCROW_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    setDraftMessage("Draft saved for this browser session (expires in 2 hours).");
    setError("");
    setWarning("");
    setSuccess("");
  };

  const handleVerifyCounterparty = async () => {
    setVerifyMessage(null);
    setError("");

    const email = form.counterpartyEmail.trim().toLowerCase();
    if (!email) {
      setVerifyMessage({
        tone: "error",
        text: "Enter counterparty email before verification.",
      });
      return;
    }

    setVerifyLoading(true);
    try {
      const response = await fetch("/api/escrows/verify-counterparty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          initiatorRole: form.initiatorRole,
          amountNgn: Number.isFinite(amountValue) ? amountValue : undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setVerifyMessage({
          tone: "error",
          text: payload.error || "Unable to verify counterparty account.",
        });
        return;
      }

      if (payload.canProceed) {
        setVerifyMessage({
          tone: "success",
          text: payload.message || "Counterparty account verified.",
        });
      } else {
        setVerifyMessage({
          tone: "error",
          text: payload.message || "Counterparty is not currently eligible for escrow.",
        });
      }
    } catch {
      setVerifyMessage({
        tone: "error",
        text: "Unable to verify counterparty account.",
      });
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit) return;

    setLoading(true);
    setError("");
    setWarning("");
    setSuccess("");
    setDraftMessage("");

    try {
      const response = await fetch("/api/escrows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          amount: amountValue,
          category: form.category,
          initiatorRole: form.initiatorRole,
          counterpartyEmail: form.counterpartyEmail.trim(),
          ...(form.initiatorRole === "BUYER"
            ? { sellerEmail: form.counterpartyEmail.trim() }
            : { buyerEmail: form.counterpartyEmail.trim() }),
          inspectionPeriod: form.inspectionPeriod,
          deliveryDeadline: form.deliveryDeadline
            ? toIsoStartOfDay(form.deliveryDeadline)
            : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to create escrow");
        setLoading(false);
        return;
      }

      if (data.invitationSent) {
        if (data.invitationEmailDispatched === false) {
          setWarning(
            data.message ||
              "Counterparty invite was created, but email delivery failed. Resend once mail configuration is fixed."
          );
        } else {
          setSuccess(
            data.message ||
              "Counterparty not found. Invitation email has been sent. Escrow will continue after they sign up."
          );
        }
        setLoading(false);
        return;
      }

      window.sessionStorage.removeItem(ESCROW_DRAFT_STORAGE_KEY);
      router.push(`/dashboard/escrows/${data.escrow.id}`);
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8 md:gap-10">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">
              SureDeal
            </span>
            <div className="hidden items-center gap-8 md:flex">
              <Link
                href="/dashboard"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
              >
                Escrows
              </Link>
              <Link
                href="/dashboard/disputes"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Disputes
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden items-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 lg:flex">
              <Search className="mr-2 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="text"
                placeholder="Search escrows..."
                className="w-36 border-none bg-transparent text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
              />
            </div>
            <Bell className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]" />
            <Settings className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]" />
            <div className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#0A2442] text-xs font-bold text-white ring-2 ring-[#C8F542]">
              A
            </div>
          </div>
        </div>
      </nav>

      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 md:py-12">
        <div className="mb-12 flex items-start gap-4 rounded-[24px] border-l-4 border-[#006C52] bg-[#73FCCF]/35 p-6 dark:border-[#73FCCF] dark:bg-[#0E3C3A]/75">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#006C52] dark:text-[#A4F4DE]" />
          <div>
            <h2 className="text-base font-bold text-[#00513D] dark:text-[#C9F6E7]">
              High-Value Transaction Identity Verification
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#00513D]/80 dark:text-[#A4F4DE]">
              Escrows exceeding NGN 100,000 require both parties to have completed Tier 2 KYC
              verification. Ensure your documentation is up to date to prevent funding delays.
            </p>
          </div>
        </div>

        {!kycLoading && kycStatus !== "VERIFIED" ? (
          <div className="mb-8 rounded-2xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-5 text-[#93000A]">
            <p className="text-sm font-semibold">
              You must complete KYC (BVN, document, and liveness) before creating any escrow.
            </p>
            <Link href="/dashboard/kyc" className="mt-3 inline-block text-sm font-bold underline">
              Start KYC verification
            </Link>
          </div>
        ) : null}

        <header className="mb-12">
          <h1 className="font-headline text-4xl font-extrabold tracking-tighter sm:text-5xl md:text-6xl">
            Create New Escrow
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#444935] dark:text-[#9EA8CC] sm:text-lg md:text-xl">
            Define the terms of your secure transaction. Funds are held in our Ethereal Vault
            until all conditions are satisfied.
          </p>
        </header>

        {error ? (
          <div className="mb-8 flex items-start gap-3 rounded-2xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-4 text-[#93000A]">
            <CircleAlert className="mt-0.5 h-5 w-5" />
            <p className="text-sm font-medium">{error}</p>
          </div>
        ) : null}

        {warning ? (
          <div className="mb-8 flex items-start gap-3 rounded-2xl border border-[#FFB74D]/35 bg-[#FFF3E0] p-4 text-[#8A4B00] dark:border-[#B57A2A]/50 dark:bg-[#2E240F] dark:text-[#FFD28C]">
            <Info className="mt-0.5 h-5 w-5" />
            <p className="text-sm font-medium">{warning}</p>
          </div>
        ) : null}

        {success ? (
          <div className="mb-8 flex items-start gap-3 rounded-2xl border border-[#006C52]/20 bg-[#73FCCF]/30 p-4 text-[#00513D]">
            <Info className="mt-0.5 h-5 w-5" />
            <p className="text-sm font-medium">{success}</p>
          </div>
        ) : null}

        {draftMessage ? (
          <div className="mb-8 flex items-start gap-3 rounded-2xl border border-[#006C52]/20 bg-[#E9F2DA] p-4 text-[#00513D]">
            <Info className="mt-0.5 h-5 w-5" />
            <p className="text-sm font-medium">{draftMessage}</p>
          </div>
        ) : null}

        <form className="space-y-10" onSubmit={handleSubmit}>
          <section>
            <div className="mb-6 flex items-center gap-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#C8F542] text-xs font-bold text-[#3B4D00]">
                01
              </span>
              <h2 className="font-headline text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
                Deal Details
              </h2>
            </div>

            <div className="space-y-6 rounded-[32px] bg-white dark:bg-[#111A42] p-6 shadow-sm md:p-8">
              <div>
                <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">Title</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Acquisition of Premium Domain Name"
                  className={inputBaseClass}
                  required
                />
              </div>

              <div>
                <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                  Description
                </label>
                <textarea
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Detail the specific deliverables and expectations for this deal..."
                  className="w-full rounded-[24px] border-none bg-[#EDEFE8] dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-2 focus:ring-[#C8F542]"
                />
              </div>

              <div className="max-w-sm">
                <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className={`${inputBaseClass} appearance-none pr-12`}
                >
                  {categoryOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section>
            <div className="mb-6 flex items-center gap-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#C8F542] text-xs font-bold text-[#3B4D00]">
                02
              </span>
              <h2 className="font-headline text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
                Counterparty
              </h2>
            </div>

            <div className="rounded-[32px] bg-white dark:bg-[#111A42] p-6 shadow-sm md:p-8">
              <div className="mb-4 rounded-[24px] bg-[#F2F4ED] dark:bg-[#0B1227] p-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, initiatorRole: "BUYER" })}
                    className={[
                      "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                      form.initiatorRole === "BUYER"
                        ? "bg-[#C8F542] text-[#3B4D00]"
                        : "text-[#444935] dark:text-[#9EA8CC] hover:bg-white dark:bg-[#111A42]",
                    ].join(" ")}
                  >
                    I am the Buyer
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, initiatorRole: "SELLER" })}
                    className={[
                      "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                      form.initiatorRole === "SELLER"
                        ? "bg-[#C8F542] text-[#3B4D00]"
                        : "text-[#444935] dark:text-[#9EA8CC] hover:bg-white dark:bg-[#111A42]",
                    ].join(" ")}
                  >
                    I am the Seller
                  </button>
                </div>
              </div>

              <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                {form.initiatorRole === "BUYER" ? "Seller email" : "Buyer email"}
              </label>
              <div className="flex flex-col gap-3 md:flex-row">
                <input
                  type="email"
                  value={form.counterpartyEmail}
                  onChange={(e) => setForm({ ...form, counterpartyEmail: e.target.value })}
                  placeholder={
                    form.initiatorRole === "BUYER"
                      ? "seller@example.com"
                      : "buyer@example.com"
                  }
                  className={`${inputBaseClass} md:flex-1`}
                  required
                />
                <button
                  type="button"
                  onClick={handleVerifyCounterparty}
                  disabled={verifyLoading}
                  className="rounded-full bg-[#85FB9A] px-6 py-4 text-sm font-semibold text-[#005320] transition-transform active:scale-95"
                >
                  {verifyLoading ? "Verifying..." : "Verify Account"}
                </button>
              </div>
              {verifyMessage ? (
                <p
                  className={[
                    "mt-3 text-xs font-semibold",
                    verifyMessage.tone === "success"
                      ? "text-[#007431]"
                      : verifyMessage.tone === "warning"
                        ? "text-[#8A4B00]"
                        : "text-[#93000A]",
                  ].join(" ")}
                >
                  {verifyMessage.text}
                </p>
              ) : null}
              <p className="mt-3 flex items-center gap-2 text-xs text-[#747963] dark:text-[#8B97B5]">
                <Info className="h-3.5 w-3.5" /> We&apos;ll invite this user to join the escrow via
                email if they don&apos;t have an account.
              </p>
            </div>
          </section>

          <section>
            <div className="mb-6 flex items-center gap-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#C8F542] text-xs font-bold text-[#3B4D00]">
                03
              </span>
              <h2 className="font-headline text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
                Amount and Terms
              </h2>
            </div>

            <div className="space-y-6 rounded-[32px] border-t-2 border-[#C8F542] bg-white dark:bg-[#111A42] p-6 shadow-sm md:p-8">
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">Amount</label>
                  <div className="relative">
                    <span className="absolute left-5 top-1/2 -translate-y-1/2 text-xs font-bold uppercase text-[#006C52]">
                      NGN
                    </span>
                    <input
                      type="number"
                      min={500}
                      step="0.01"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      placeholder="0.00"
                      className={`${inputBaseClass} pl-16 font-ledger text-xl font-bold`}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                    Inspection period
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={form.inspectionPeriod}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          inspectionPeriod: Math.max(1, Number.parseInt(e.target.value || "1", 10)),
                        })
                      }
                      className={`${inputBaseClass} pr-16`}
                      required
                    />
                    <span className="absolute right-5 top-1/2 -translate-y-1/2 text-sm text-[#444935] dark:text-[#9EA8CC]">
                      Days
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                <p className="text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]">
                  Estimated platform fee: {formatNaira(estimatedFeeNgn)}
                </p>
                <p className="mt-2 text-sm font-semibold text-[#006C52]">
                  Buyer total payable: {formatNaira(estimatedTotalPayableNgn)}
                </p>
                <p className="mt-3 text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                  Buyer pays platform fee at checkout. Seller receives the full escrow principal on successful payout.
                </p>
              </div>
            </div>
          </section>

          <section>
            <div className="mb-6 flex items-center gap-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#C8F542] text-xs font-bold text-[#3B4D00]">
                04
              </span>
              <h2 className="font-headline text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">Deadlines</h2>
            </div>

            <div className="grid gap-4 rounded-[32px] bg-white dark:bg-[#111A42] p-6 shadow-sm md:grid-cols-2 md:p-8">
              <div>
                <label className="mb-2 ml-1 block text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">Deadline</label>
                <div className="relative">
                  <input
                    type="date"
                    value={form.deliveryDeadline}
                    onChange={(e) => setForm({ ...form, deliveryDeadline: e.target.value })}
                    className={`${inputBaseClass} text-sm text-[#444935] dark:text-[#9EA8CC]`}
                  />
                  <CalendarDays className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]" />
                </div>
              </div>

              <div className="flex items-center justify-center rounded-[24px] bg-[#EDEFE8] dark:bg-[#111A42] px-4 py-5 text-center">
                <div>
                  <p className="text-[11px] font-label uppercase tracking-[0.16em] text-[#444935] dark:text-[#9EA8CC]">
                    Estimated Completion
                  </p>
                  <p className="mt-1 text-lg font-bold text-[#006C52] sm:text-xl">
                    Automatic release in {form.inspectionPeriod} day
                    {form.inspectionPeriod === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-4 border-t border-[#C4C9AF] dark:border-[#2A3550]/30 pt-8 md:flex-row">
            <button
              type="submit"
              disabled={loading || !canSubmit}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] px-8 py-4 text-sm font-bold text-[#3B4D00] transition-transform disabled:cursor-not-allowed disabled:opacity-60 md:w-auto"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Create Escrow"}
            </button>

            <button
              type="button"
              onClick={handleSaveDraft}
              className="w-full rounded-full border border-[#C4C9AF] px-8 py-4 text-sm font-semibold text-[#191C18] transition-colors hover:bg-[#EDEFE8] dark:border-[#2A3550] dark:bg-[#111A42] dark:text-[#EFF2EB] md:w-auto"
            >
              Save Draft
            </button>
          </div>
          <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">
            Drafts are kept only in this browser session and auto-expire after 2 hours.
          </p>
        </form>
      </main>

      <footer className="mx-auto mt-16 flex w-full max-w-screen-2xl flex-col items-center justify-between gap-6 border-t border-[#C4C9AF] px-4 py-10 text-center dark:border-[#2A3550]/20 sm:px-6 md:flex-row md:px-8 md:text-left">
        <div>
          <p className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</p>
          <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC]">Precision engineered escrow solutions.</p>
        </div>
        <div className="flex gap-8 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]/70">
          <Link href="/legal/terms" className="hover:text-[#006C52]">
            Security Protocol
          </Link>
          <Link href="/help" className="hover:text-[#006C52]">
            API Reference
          </Link>
          <Link href="/legal/privacy" className="hover:text-[#006C52]">
            Legal Vault
          </Link>
        </div>
      </footer>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] bg-white px-4 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl dark:border-[#2A3550]/20 dark:bg-[#111A42]/80 md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
          <span className="mt-1 text-[8px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


