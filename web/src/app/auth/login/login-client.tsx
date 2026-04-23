"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  ArrowRight,
  AtSign,
  Gavel,
  HelpCircle,
  Loader2,
  Lock,
  Shield,
  ShieldCheck,
} from "lucide-react";

interface LoginClientProps {
  registered: boolean;
  verified: boolean;
  passwordReset: boolean;
  acceptInvite: boolean;
}

export function LoginClient({
  registered,
  verified,
  passwordReset,
  acceptInvite,
}: LoginClientProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "", otp: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", {
        email: form.email,
        password: form.password,
        otp: form.otp,
        redirect: false,
      });

      if (!result || result.error) {
        setError(result?.error || "Invalid email or password");
        setLoading(false);
        return;
      }

      if (acceptInvite) {
        const acceptResponse = await fetch("/api/admin/invitations/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const acceptPayload = await acceptResponse.json();
        if (!acceptResponse.ok) {
          setError(
            acceptPayload?.error ||
              "Sign in succeeded but invite acceptance failed. Retry the invite link."
          );
          setLoading(false);
          return;
        }
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F8FAF3] text-[#191C18] dark:bg-[#050813] dark:text-[#EFF2EB]">
      <div
        className="pointer-events-none absolute inset-0 dark:hidden"
        style={{
          backgroundColor: "#F8FAF3",
          backgroundImage:
            "radial-gradient(at 0% 0%, hsla(75, 91%, 61%, 0.15) 0px, transparent 50%), radial-gradient(at 100% 0%, hsla(164, 100%, 71%, 0.1) 0px, transparent 50%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 hidden dark:block"
        style={{
          backgroundColor: "#050813",
          backgroundImage:
            "radial-gradient(at 0% 0%, hsla(75, 91%, 61%, 0.08) 0px, transparent 45%), radial-gradient(at 100% 0%, hsla(164, 100%, 71%, 0.06) 0px, transparent 45%)",
        }}
      />

      <main className="relative flex min-h-screen items-center justify-center p-6 sm:p-12 lg:justify-start lg:pl-[11%] lg:pr-[38%]">
        <div className="w-full max-w-[440px]">
          <header className="mb-10 text-center">
            <div className="mb-6 inline-flex items-center justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#C8F542] shadow-lg shadow-[#C8F542]/20">
                <Shield className="h-6 w-6 text-[#566E00]" />
              </div>
            </div>
            <h1 className="mb-2 font-headline text-3xl font-black tracking-tighter text-neutral-900 dark:text-lime-300">
              SureDeal
            </h1>
            <p className="font-medium tracking-tight text-neutral-700 dark:text-emerald-300">
              Secure access to your ethereal vault.
            </p>
          </header>

          <section className="relative overflow-hidden rounded-[32px] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8 shadow-[0_20px_60px_-15px_rgba(25,28,24,0.06)]">
            <div
              className="pointer-events-none absolute right-0 top-0 h-24 w-24 opacity-[0.04]"
              style={{
                backgroundImage: "radial-gradient(#191c18 1px, transparent 0)",
                backgroundSize: "8px 8px",
              }}
            />

            <form className="space-y-6" onSubmit={handleSubmit}>
              {registered && (
                <div className="rounded-[14px] border border-[#85FB9A]/50 bg-[#85FB9A]/20 p-3 text-sm text-[#005320]">
                  Account created. Check your email for your verification code.
                </div>
              )}
              {verified && (
                <div className="rounded-[14px] border border-[#73FCCF]/50 bg-[#73FCCF]/20 p-3 text-sm text-[#00513D]">
                  Email verified. You can now sign in.
                </div>
              )}
              {passwordReset && (
                <div className="rounded-[14px] border border-[#73FCCF]/50 bg-[#73FCCF]/20 p-3 text-sm text-[#00513D]">
                  Password reset successful. Sign in with your new password.
                </div>
              )}
              {error && (
                <div className="rounded-[14px] border border-[#FFDAD6] bg-[#FFDAD6]/65 p-3 text-sm text-[#93000A]">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <label
                  className="ml-1 block font-label text-xs uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC]"
                  htmlFor="email"
                >
                  Email Address
                </label>
                <div className="relative">
                  <input
                    className="w-full rounded-[14px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                    id="email"
                    placeholder="name@company.com"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    required
                  />
                  <AtSign className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/35" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="ml-1 flex items-center justify-between">
                  <label
                    className="font-label text-xs uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC]"
                    htmlFor="password"
                  >
                    Password
                  </label>
                  <Link
                    className="text-[11px] font-bold text-[#006C52] transition-all hover:underline"
                    href="/auth/forgot-password"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    className="w-full rounded-[14px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                    id="password"
                    placeholder="••••••••"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                  />
                  <Lock className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC]/35" />
                </div>
              </div>

              <div className="space-y-2">
                <label
                  className="ml-1 block font-label text-xs uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC]"
                  htmlFor="otp"
                >
                  2FA Code (If Enabled)
                </label>
                <input
                  className="w-full rounded-[14px] border-none bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 font-mono text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#444935] dark:text-[#9EA8CC]/40 focus:ring-2 focus:ring-[#4F6600]"
                  id="otp"
                  placeholder="123456"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.otp}
                  onChange={(e) =>
                    setForm({ ...form, otp: e.target.value.replace(/\D/g, "").slice(0, 6) })
                  }
                />
              </div>

              <button
                className="group flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-4 font-headline text-lg font-bold text-[#566E00] transition-all duration-300 hover:shadow-xl hover:shadow-[#C8F542]/30 active:scale-[0.98]"
                disabled={loading}
                type="submit"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#566E00]" />
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-8 border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-8 text-center">
              <p className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
                New to SureDeal?
                <Link className="ml-1 font-bold text-[#006C52] hover:underline" href="/auth/register">
                  Create account
                </Link>
              </p>
            </div>
          </section>

          <footer className="mt-8 flex justify-center gap-8">
            <a
              className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:text-neutral-900 dark:text-lime-300 dark:hover:text-emerald-300"
              href="/help"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Help Center
            </a>
            <a
              className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:text-neutral-900 dark:text-lime-300 dark:hover:text-emerald-300"
              href="/legal/privacy"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy
            </a>
            <a
              className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:text-neutral-900 dark:text-lime-300 dark:hover:text-emerald-300"
              href="/legal/terms"
            >
              <Gavel className="h-3.5 w-3.5" />
              Terms
            </a>
          </footer>
        </div>
      </main>

      <aside className="fixed right-0 top-0 hidden h-full w-1/3 overflow-hidden lg:block">
        <div className="relative h-full w-full bg-[#E7E9E2] dark:bg-[#171F3D]">
          <img
            className="h-full w-full object-cover opacity-40 mix-blend-multiply"
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuBZl0nLTgKz-4uyoY275X-5VPArNUUGVTYMwlrO3T-Ol8KdMgFo3DNXMpCxck01-DSkhUYTtL4vNYDJgcxrYeXw9xx0FKjnSWiq5OhCjNENg8S5iXxeS_WKMx9C_U8zBB71TTQ622L8Z-_DB6TUdFyzAJhqRELSVq43p_jy43CWSZaj_YVGkkQtkx3LSAy-tC-gy-EN-4VAGoBAHmyUjFj29vafqJWwVn2mZntls3E672bnmb10GAlvFdjRUJ36DSpBrurx-akkySI"
            alt="Abstract mint architectural backdrop"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-[#F8FAF3] via-transparent to-transparent dark:from-[#050813]" />
          <div className="absolute bottom-12 left-12 right-12">
            <div className="rounded-[28px] border border-[#C4C9AF] dark:border-[#2A3550]/25 bg-white dark:bg-[#111A42]/70 p-8 backdrop-blur-[40px]">
              <div className="mb-4 flex items-center gap-3">
                <div className="h-2 w-2 rounded-full bg-[#006E2D]" />
                <span className="font-label text-[10px] uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                  Security Status
                </span>
              </div>
              <p className="font-headline text-[2rem] font-bold leading-tight text-[#191C18] dark:text-[#EFF2EB]">
                Your transactions are secured with military-grade encryption.
              </p>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}


