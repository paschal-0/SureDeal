"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LEGAL_POLICY_VERSION } from "@/lib/legal";
import {
  CircleUserRound,
  Info,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";

export default function RegisterPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefilledEmail = searchParams.get("email")?.trim() || "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: prefilledEmail,
    phone: "",
    password: "",
    acceptTerms: false,
    acceptPrivacy: false,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          policyVersion: LEGAL_POLICY_VERSION,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Registration failed");
        setLoading(false);
        return;
      }

      const normalizedEmail = form.email.trim().toLowerCase();
      router.push(
        `/auth/verify-email?email=${encodeURIComponent(
          normalizedEmail
        )}&registered=true`
      );
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <main className="relative z-10 mx-auto grid w-full max-w-7xl flex-grow items-center gap-12 px-6 py-12 md:py-24 lg:grid-cols-2">
        <section className="flex flex-col space-y-12">
          <header className="space-y-6">
            <div className="inline-flex items-center space-x-3 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2">
              <span className="h-2 w-2 rounded-full bg-[#006C52]" />
              <span className="font-label text-xs uppercase tracking-widest text-[#006C52]">
                Secure Onboarding
              </span>
            </div>
            <h1 className="font-headline text-5xl font-extrabold leading-[0.9] tracking-tighter text-[#191C18] dark:text-[#EFF2EB] md:text-7xl">
              Join the <span className="text-[#006C52]">Ethereal Vault</span> of Trust.
            </h1>
            <p className="max-w-md text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-xl">
              SureDeal provides professional escrow services for modern creators and businesses.
              Build confidence in every transaction.
            </p>
          </header>

          <div className="group relative max-w-sm">
            <div className="absolute -inset-1 rounded-[24px] bg-gradient-to-br from-[#C8F542] to-[#73FCCF] opacity-20 blur transition duration-1000 group-hover:opacity-30" />
            <div className="relative space-y-4 rounded-[24px] bg-white dark:bg-[#111A42] p-8">
              <div className="flex items-center justify-between">
                <span className="font-ledger text-xs text-[#444935] dark:text-[#9EA8CC]">TRUST_PROTOCOL_ACTIVE</span>
                <ShieldCheck className="h-5 w-5 text-[#006C52]" />
              </div>
              <div className="h-[2px] w-full bg-[#F2F4ED] dark:bg-[#0B1227]">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-br from-[#C8F542] to-[#73FCCF]" />
              </div>
              <p className="text-sm italic leading-snug">
                &ldquo;The most intuitive financial interface I&apos;ve ever experienced. It feels
                like high-end stationery.&rdquo;
              </p>
            </div>
          </div>
        </section>

        <section className="relative">
          <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-gradient-to-br from-[#C8F542] to-[#73FCCF] opacity-20 blur-[120px]" />
          <div className="relative rounded-[40px] border-[1.75px] border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42] p-8 shadow-[0_32px_64px_-16px_rgba(25,28,24,0.04)] md:p-12">
            <div className="mb-10 text-center lg:text-left">
              <h2 className="mb-2 font-headline text-4xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Create Account</h2>
              <p className="text-[#444935] dark:text-[#9EA8CC]">Step into a safer financial future.</p>
            </div>

            <form className="space-y-6" onSubmit={handleSubmit}>
              {error && (
                <div className="rounded-[14px] border border-[#FFDAD6] bg-[#FFDAD6]/70 p-3 text-sm text-[#93000A]">
                  {error}
                </div>
              )}

              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="ml-4 font-label text-xs uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                    Full Name
                  </label>
                  <div className="relative">
                    <input
                      className="w-full rounded-xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                      placeholder="John Doe"
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      required
                    />
                    <CircleUserRound className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/40" />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="ml-4 font-label text-xs uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                    Email
                  </label>
                  <div className="relative">
                    <input
                      className="w-full rounded-xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                      placeholder="name@company.com"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      required
                    />
                    <Mail className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/40" />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="ml-4 font-label text-xs uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                  Phone <span className="opacity-50">(Optional)</span>
                </label>
                <div className="relative">
                  <input
                    className="w-full rounded-xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                    placeholder="+1 (555) 000-0000"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                  <Phone className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/40" />
                </div>
              </div>

              <div className="space-y-2">
                <label className="ml-4 font-label text-xs uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                  Password
                </label>
                <div className="relative">
                  <input
                    className="w-full rounded-xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                    placeholder="••••••••"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                    minLength={8}
                  />
                  <Lock className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/40" />
                </div>
              </div>

              <div className="flex items-start space-x-3 rounded-lg border border-transparent bg-[#73FCCF]/20 p-4 dark:border-[#3ECFA5]/25 dark:bg-[#1A2A3A]">
                <Info className="mt-0.5 h-4 w-4 text-[#006C52] dark:text-[#73FCCF]" />
                <p className="text-xs leading-relaxed text-[#007459] dark:text-[#C9F6E7]">
                  You&apos;ll verify with a 6-digit code sent to email. Ensure you have access to
                  your inbox immediately after clicking join.
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex items-start gap-2 text-xs text-[#444935] dark:text-[#9EA8CC]">
                  <input
                    type="checkbox"
                    checked={form.acceptTerms}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, acceptTerms: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#C4C9AF] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span>
                    I agree to the{" "}
                    <Link href="/legal/terms" className="font-semibold text-[#006C52] underline">
                      Terms of Service
                    </Link>
                    .
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-[#444935] dark:text-[#9EA8CC]">
                  <input
                    type="checkbox"
                    checked={form.acceptPrivacy}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, acceptPrivacy: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#C4C9AF] text-[#4F6600] focus:ring-[#C8F542]"
                  />
                  <span>
                    I agree to the{" "}
                    <Link href="/legal/privacy" className="font-semibold text-[#006C52] underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
              </div>

              <div className="flex flex-col space-y-6 pt-4">
                <button
                  className="group relative h-16 w-full overflow-hidden rounded-full bg-[#C8F542] font-headline text-3xl font-bold text-[#566E00] shadow-xl shadow-[#C8F542]/20 transition-all hover:scale-[1.02] active:scale-95 md:text-2xl"
                  type="submit"
                  disabled={loading || !form.acceptTerms || !form.acceptPrivacy}
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-[#C8F542] to-[#73FCCF] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                  <span className="relative z-10">
                    {loading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : "Create Account"}
                  </span>
                </button>
                <div className="flex items-center justify-center space-x-1 text-sm">
                  <span className="text-[#444935] dark:text-[#9EA8CC]">Already have an account?</span>
                  <Link
                    className="font-bold text-[#006C52] underline-offset-4 transition-all hover:underline"
                    href="/auth/login"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            </form>

            <div className="mt-12 flex items-center justify-center space-x-6 grayscale opacity-40">
              <div className="h-4 w-5 rounded-sm bg-[#747963]" />
              <div className="h-4 w-5 rounded-sm bg-[#747963]" />
              <div className="h-4 w-5 rounded-sm bg-[#747963]" />
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between space-y-4 px-6 py-8 font-label text-[10px] uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]/40 md:flex-row md:space-y-0">
        <div>© 2024 SureDeal Financial Systems</div>
        <div className="flex space-x-8">
          <a
            className="transition-colors hover:text-[#191C18] dark:text-[#EFF2EB]"
            href="/legal/privacy"
          >
            Privacy Vault
          </a>
          <a
            className="transition-colors hover:text-[#191C18] dark:text-[#EFF2EB]"
            href="/legal/terms"
          >
            Terms of Trust
          </a>
          <a className="transition-colors hover:text-[#191C18] dark:text-[#EFF2EB]" href="/status">
            Policy {LEGAL_POLICY_VERSION}
          </a>
        </div>
      </footer>

      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute left-[-5%] top-[-10%] h-[40%] w-[40%] rounded-full bg-[#C8F542]/5 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-5%] h-[40%] w-[40%] rounded-full bg-[#73FCCF]/5 blur-[120px]" />
      </div>
    </div>
  );
}

