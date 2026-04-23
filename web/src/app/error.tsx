"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Bell, CloudOff, Headset, Settings, ShieldCheck, UserCircle2 } from "lucide-react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

function buildCorrelationId(digest?: string) {
  if (digest && digest.trim()) {
    return `SD-${digest.slice(0, 16).toUpperCase()}`;
  }
  const random = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `SD-VAULT-${random}`;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const timestampUtc = useMemo(() => new Date().toISOString().replace("T", " ").replace("Z", " UTC"), []);
  const correlationId = useMemo(() => buildCorrelationId(error.digest), [error.digest]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <header className="sticky top-0 z-50 flex w-full items-center justify-between bg-[#F2F4ED] dark:bg-[#0B1227]/80 px-6 py-3 backdrop-blur-2xl">
        <span className="font-headline text-2xl font-bold tracking-tight">SureDeal</span>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-full p-2 text-[#006C52] transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5" />
          </button>
          <button type="button" className="rounded-full p-2 text-[#006C52] transition-colors hover:bg-[#C8F542]/10">
            <Settings className="h-5 w-5" />
          </button>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
            <UserCircle2 className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-12">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[760px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(at_0%_0%,#C8F542,transparent_50%),radial-gradient(at_100%_0%,#73FCCF,transparent_50%),radial-gradient(at_50%_100%,#F8FAF3,transparent_55%)] opacity-35 blur-[120px]" />

        <div className="relative z-10 flex w-full max-w-3xl flex-col items-center text-center">
          <div className="relative mb-10">
            <div className="flex h-32 w-32 items-center justify-center rounded-full bg-white dark:bg-[#111A42] shadow-xl">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#73FCCF]/30">
                <CloudOff className="h-12 w-12 text-[#006C52]" />
              </div>
            </div>
            <div className="absolute -right-4 -top-4 h-12 w-12 rounded-xl bg-[#3ECFA5]/20 blur-sm" />
          </div>

          <h1 className="mb-6 font-headline text-5xl font-extrabold leading-[1.05] tracking-tight md:text-7xl">
            Something failed while loading this view.
          </h1>
          <p className="mb-12 max-w-2xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
            This is likely a temporary connection interrupt. We secured your data and are standing by to reconnect.
          </p>

          <div className="flex w-full flex-col items-center justify-center gap-4 sm:flex-row">
            <button
              type="button"
              onClick={reset}
              className="w-full rounded-full bg-[#C8F542] px-8 py-4 text-base font-bold text-[#566E00] shadow-lg shadow-[#4F6600]/10 transition-all duration-300 hover:bg-gradient-to-br hover:from-[#C8F542] hover:to-[#73FCCF] active:scale-95 sm:w-auto"
            >
              Try Again
            </button>
            <Link
              href="/dashboard"
              className="w-full rounded-full bg-white dark:bg-[#111A42] px-8 py-4 text-center text-base font-semibold text-[#191C18] dark:text-[#EFF2EB] transition-colors duration-300 hover:bg-[#F2F4ED] dark:bg-[#0B1227] active:scale-95 sm:w-auto"
            >
              Back to Dashboard
            </Link>
          </div>

          <Link
            href="/dashboard/settings"
            className="mt-8 inline-flex items-center gap-2 font-semibold text-[#006C52] transition-opacity hover:opacity-80"
          >
            <Headset className="h-5 w-5" />
            Contact Support
          </Link>
        </div>
      </main>

      <footer className="w-full bg-[#F2F4ED] dark:bg-[#0B1227]/50 px-8 py-8 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 border-t border-[#C4C9AF] dark:border-[#2A3550]/25 pt-6 md:flex-row">
          <div className="flex flex-col gap-1 text-center md:text-left">
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]/80">Correlation ID</span>
            <code className="rounded-lg bg-white dark:bg-[#111A42] px-3 py-1 font-mono text-sm text-[#006C52]">{correlationId}</code>
          </div>

          <div className="hidden h-12 w-px bg-[#C4C9AF]/30 md:block" />

          <div className="flex flex-col gap-1 text-center md:text-left">
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]/80">System Timestamp</span>
            <span className="font-mono text-sm text-[#191C18] dark:text-[#EFF2EB]">{timestampUtc}</span>
          </div>

          <div className="flex items-center gap-3 rounded-full bg-white dark:bg-[#111A42] px-4 py-2 ring-1 ring-[#C4C9AF]/20">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#3ECFA5]" />
            <span className="text-xs font-semibold text-[#444935] dark:text-[#9EA8CC]">Core Vault: Protected</span>
            <ShieldCheck className="h-4 w-4 text-[#006C52]" />
          </div>
        </div>
      </footer>
    </div>
  );
}

