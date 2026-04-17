"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock3,
  Loader2,
  RotateCw,
  ShieldCheck,
  ShieldEllipsis,
} from "lucide-react";

interface VerifyEmailClientProps {
  initialEmail?: string;
  registered?: boolean;
}

function maskEmail(email: string) {
  const trimmed = email.trim().toLowerCase();
  const [name, domain] = trimmed.split("@");
  if (!name || !domain) return "ma***@domain.com";
  return `${name.slice(0, 2)}***@${domain}`;
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function VerifyEmailClient({
  initialEmail = "",
  registered = false,
}: VerifyEmailClientProps) {
  const router = useRouter();
  const normalizedInitialEmail = useMemo(
    () => initialEmail.trim().toLowerCase(),
    [initialEmail]
  );
  const [email, setEmail] = useState(normalizedInitialEmail);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [expiresIn, setExpiresIn] = useState(5 * 60 - 1);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    const timer = setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const code = digits.join("");

  const handleDigitChange = (index: number, value: string) => {
    const sanitized = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = sanitized;
    setDigits(next);

    if (sanitized && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (
    index: number,
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);

    if (!pasted) return;

    const next = Array(6).fill("");
    pasted.split("").forEach((char, idx) => {
      next[idx] = char;
    });
    setDigits(next);

    const nextFocus = Math.min(pasted.length, 5);
    inputRefs.current[nextFocus]?.focus();
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    if (code.length !== 6) {
      setError("Enter the full 6-digit verification code.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Verification failed.");
        setLoading(false);
        return;
      }

      router.push("/auth/login?verified=true");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/auth/verify-email/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to resend code.");
        setResending(false);
        return;
      }

      setSuccess(payload.message || "Verification code sent.");
      setExpiresIn(5 * 60 - 1);
      setDigits(Array(6).fill(""));
      inputRefs.current[0]?.focus();
    } catch {
      setError("Unable to resend code right now.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#F8FAF3] dark:bg-[#050813] px-6 py-12 text-[#191C18] dark:text-[#EFF2EB]">
      <div className="pointer-events-none fixed inset-0 opacity-10 [background:radial-gradient(circle_at_top_right,#C8F542_0%,transparent_40%),radial-gradient(circle_at_bottom_left,#73FCCF_0%,transparent_40%)]" />

      <div className="fixed left-1/2 top-8 z-20 -translate-x-1/2 md:left-auto md:right-12 md:translate-x-0">
        <div className="flex items-center gap-2 rounded-full bg-[#006C52]/10 px-4 py-2">
          <div className="h-2 w-2 animate-pulse rounded-full bg-[#006C52]" />
          <span className="font-headline text-[10px] font-black uppercase tracking-[0.2em] text-[#006C52]">
            Secure Vault Protocol
          </span>
        </div>
      </div>

      <main className="relative z-10 w-full max-w-[480px]">
        <div className="mb-12 flex justify-center">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C8F542]">
              <ShieldCheck className="h-5 w-5 text-[#566E00]" />
            </div>
            <h1 className="font-headline text-2xl font-black uppercase tracking-tighter text-[#191C18] dark:text-[#EFF2EB]">
              SureDeal
            </h1>
          </div>
        </div>

        <div className="rounded-[40px] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8 shadow-sm md:p-12">
          <div className="mb-10 text-center">
            <h2 className="mb-4 font-headline text-5xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-4xl">
              Check your email
            </h2>
            <p className="mx-auto max-w-[320px] font-medium leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              We&apos;ve sent a 6-digit verification code to{" "}
              <span className="font-ledger text-[#006C52]">
                {maskEmail(email || normalizedInitialEmail)}
              </span>
            </p>
          </div>

          <form className="space-y-10" onSubmit={handleVerify}>
            {registered && (
              <div className="rounded-[14px] border border-[#73FCCF]/40 bg-[#73FCCF]/20 p-3 text-sm text-[#007459]">
                Account created. Enter your verification code to continue.
              </div>
            )}
            {error && (
              <div className="rounded-[14px] border border-[#FFDAD6] bg-[#FFDAD6]/70 p-3 text-sm text-[#93000A]">
                {error}
              </div>
            )}
            {success && (
              <div className="rounded-[14px] border border-[#73FCCF]/40 bg-[#73FCCF]/20 p-3 text-sm text-[#007459]">
                {success}
              </div>
            )}

            <div className="space-y-3">
              <label className="block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]" htmlFor="verify-email-address">
                Email Address
              </label>
              <input
                id="verify-email-address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-[18px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/50 focus:ring-2 focus:ring-[#C8F542]"
                required
              />
            </div>

            <div className="flex justify-between gap-2 md:gap-4">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  aria-label={`Digit ${index + 1}`}
                  className="h-16 w-12 rounded-[18px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] text-center font-ledger text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB] transition-all focus:ring-2 focus:ring-[#C8F542] md:h-20 md:w-14"
                  maxLength={1}
                  type="text"
                  inputMode="numeric"
                  value={digit}
                  onChange={(event) => handleDigitChange(index, event.target.value)}
                  onKeyDown={(event) => handleKeyDown(index, event)}
                  onPaste={handlePaste}
                />
              ))}
            </div>

            <div className="space-y-4">
              <button
                className="w-full rounded-full bg-[#C8F542] py-5 font-headline text-xl font-bold text-[#566E00] transition-all duration-200 hover:shadow-lg hover:shadow-[#C8F542]/20 active:scale-[0.98]"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Verifying...
                  </span>
                ) : (
                  "Verify Email"
                )}
              </button>
              <button
                className="w-full rounded-full bg-[#EDEFE8] dark:bg-[#111A42] py-5 font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors duration-200 hover:bg-[#E1E3DD] dark:bg-[#1B2540]"
                type="button"
                onClick={handleResend}
                disabled={resending}
              >
                {resending ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Resending...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    Resend Code
                    <RotateCw className="h-4 w-4" />
                  </span>
                )}
              </button>
            </div>
          </form>

          <div className="mt-8 flex items-center justify-center gap-2 text-sm font-medium text-[#006C52]">
            <Clock3 className="h-4 w-4" />
            <span>Code expires in {formatTime(expiresIn)}</span>
          </div>
        </div>

        <div className="mt-8 text-center">
          <p className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
            Having trouble?{" "}
            <Link className="font-bold text-[#006C52] hover:underline" href="/help">
              Contact Support
            </Link>
          </p>
        </div>
      </main>

      <div className="fixed bottom-12 right-12 hidden lg:block">
        <div className="group relative">
          <div className="absolute -inset-4 rounded-full bg-[#C8F542]/20 blur-xl transition-all group-hover:bg-[#C8F542]/30" />
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]">
            <ShieldEllipsis className="h-8 w-8 text-[#4F6600]" />
          </div>
        </div>
      </div>
    </div>
  );
}

