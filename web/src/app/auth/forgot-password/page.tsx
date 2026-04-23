"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Mail,
  Send,
  Shield,
  ShieldCheck,
  X,
} from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showToast, setShowToast] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to process your request.");
        setLoading(false);
        return;
      }

      const successMessage =
        data.message || "If the account exists, reset instructions were sent.";
      setSuccess(successMessage);
      setShowToast(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <main className="relative flex flex-grow flex-col items-center justify-center overflow-hidden px-6 py-12">
        <div className="pointer-events-none absolute inset-0 -z-10 opacity-5 [background:radial-gradient(at_0%_0%,#c8f542_0%,transparent_50%),radial-gradient(at_100%_100%,#3ecfa5_0%,transparent_50%)]" />

        {showToast && success && (
          <div className="fixed left-1/2 top-8 z-[60] w-[90%] max-w-md -translate-x-1/2">
            <div className="flex items-center gap-4 rounded-[28px] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#191C18] p-4 text-[#F8FAF3] shadow-2xl">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#C8F542]">
                <Send className="h-5 w-5 text-[#566E00]" />
              </div>
              <div>
                <p className="text-sm font-medium">Reset link dispatched</p>
                <p className="text-xs text-[#F8FAF3]/70">{success}</p>
              </div>
              <button
                className="ml-auto text-[#F8FAF3]/45 transition-colors hover:text-[#F8FAF3]"
                onClick={() => setShowToast(false)}
                type="button"
                aria-label="Close message"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        <div className="w-full max-w-[480px] space-y-8">
          <div className="text-center">
            <span className="font-headline text-5xl font-black tracking-tighter text-[#191C18] dark:text-[#EFF2EB] md:text-3xl">
              SureDeal
            </span>
          </div>

          <div className="group relative rounded-[32px] bg-white dark:bg-[#111A42] p-8 shadow-[0_40px_80px_-15px_rgba(25,28,24,0.04)] md:p-10">
            <div className="pointer-events-none absolute right-6 top-6 opacity-[0.04]">
              <div className="grid grid-cols-3 gap-2">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-1.5 w-1.5 rounded-full bg-[#191C18]" />
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <div className="space-y-2">
                <h1 className="font-headline text-3xl font-extrabold tracking-tight text-[#191C18] dark:text-[#EFF2EB]">
                  Forgot Password?
                </h1>
                <p className="text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]/80">
                  Enter your email address and we&apos;ll send you a link to reset your password
                  and regain access to your vault.
                </p>
              </div>

              <form className="space-y-6" onSubmit={handleSubmit}>
                {error && (
                  <div className="rounded-r-lg border-l-4 border-[#BA1A1A] bg-[#FFDAD6]/70 p-4">
                    <p className="text-sm font-medium text-[#93000A]">{error}</p>
                  </div>
                )}

                {!showToast && success && (
                  <div className="rounded-r-lg border-l-4 border-[#006C52] bg-[#73FCCF]/20 p-4">
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="mt-0.5 h-4 w-4 text-[#006C52]" />
                      <p className="text-sm font-medium leading-snug text-[#007459]">{success}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    className="ml-1 block font-label text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]"
                    htmlFor="email"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
                    <input
                      className="w-full rounded-[18px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] py-4 pl-12 pr-4 font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#C4C9AF] focus:ring-2 focus:ring-[#C8F542]"
                      id="email"
                      placeholder="Enter your registered email"
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <button
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-5 font-headline text-xl font-bold text-[#566E00] shadow-lg shadow-[#C8F542]/20 transition-all duration-300 active:scale-95 hover:bg-[#B8E539]"
                  disabled={loading}
                  type="submit"
                >
                  {loading ? "Sending..." : "Send Reset Link"}
                  {loading ? null : <ArrowRight className="h-5 w-5" />}
                </button>
              </form>

              <div className="pt-2 text-center">
                <Link
                  className="inline-flex items-center justify-center gap-2 text-sm font-bold text-[#006C52] transition-colors hover:text-[#007459]"
                  href="/auth/login"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to login
                </Link>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3 rounded-lg bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3 opacity-80">
              <Shield className="h-4 w-4 text-[#444935] dark:text-[#9EA8CC]/70" />
              <span className="font-label text-[11px] font-bold uppercase tracking-tight text-[#444935] dark:text-[#9EA8CC]">
                Secure Vault
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-lg bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3 opacity-80">
              <ShieldCheck className="h-4 w-4 text-[#444935] dark:text-[#9EA8CC]/70" />
              <span className="font-label text-[11px] font-bold uppercase tracking-tight text-[#444935] dark:text-[#9EA8CC]">
                AES-256 Encrypted
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

