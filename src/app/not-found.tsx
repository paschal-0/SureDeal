import Link from "next/link";
import { ArrowRight, Bell, CircleCheck, UserCircle2, Wallet } from "lucide-react";

function buildReferenceId() {
  const stamp = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `404-SD-${stamp}`;
}

export default function NotFound() {
  const referenceId = buildReferenceId();

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <header className="sticky top-0 z-50 flex items-center justify-between bg-[#F8FAF3] dark:bg-[#050813]/80 px-6 py-3 backdrop-blur-2xl">
        <span className="font-headline text-2xl font-bold tracking-tight">SureDeal</span>
        <div className="flex items-center gap-3">
          <button type="button" className="rounded-full p-2 text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5" />
          </button>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]">
            <UserCircle2 className="h-5 w-5" />
          </div>
        </div>
      </header>

      <main className="relative flex min-h-[calc(100vh-61px)] flex-col justify-center overflow-hidden px-6 py-12">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_0%_0%,#C8F542,transparent_45%),radial-gradient(circle_at_100%_0%,#3ECFA5,transparent_48%),radial-gradient(circle_at_100%_100%,#85FB9A,transparent_45%),radial-gradient(circle_at_0%_100%,#73FCCF,transparent_45%)] opacity-20 blur-[96px]" />

        <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 md:grid-cols-2">
          <div className="order-2 flex justify-center md:order-1">
            <div className="relative aspect-square w-full max-w-sm">
              <div className="absolute inset-4 -rotate-3 rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227]" />
              <div className="absolute inset-0 overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] shadow-[0_20px_60px_rgba(25,28,24,0.08)]">
                <div className="flex h-2/3 items-center justify-center bg-[radial-gradient(circle_at_0%_0%,#C8F542,transparent_45%),radial-gradient(circle_at_100%_0%,#3ECFA5,transparent_48%),radial-gradient(circle_at_100%_100%,#85FB9A,transparent_45%),radial-gradient(circle_at_0%_100%,#73FCCF,transparent_45%)]">
                  <span className="text-8xl font-bold text-white/35">404</span>
                </div>
                <div className="flex h-1/3 flex-col justify-center p-6">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#006C52]" />
                    <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">System Status</span>
                  </div>
                  <p className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">Safe Connection Secured</p>
                  <div className="mt-4 flex items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-4">
                    <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]/60">REF_ID: {referenceId}</span>
                    <CircleCheck className="h-4 w-4 text-[#006C52]" />
                  </div>
                </div>
              </div>
              <div className="absolute -bottom-4 -right-4 rounded-2xl bg-[#C8F542] px-6 py-4 font-headline text-4xl font-bold text-[#566E00] shadow-lg">
                404
              </div>
            </div>
          </div>

          <div className="order-1 space-y-8 md:order-2">
            <div className="space-y-4">
              <h1 className="font-headline text-5xl font-extrabold leading-[1.05] tracking-tight md:text-7xl">
                We couldn&apos;t find that page.
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
                It seems the link you followed might be broken or the vault has been moved. Your funds and data remain secure.
              </p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#C8F542] px-8 py-4 text-lg font-semibold text-[#566E00] transition-all hover:bg-gradient-to-r hover:from-[#C8F542] hover:to-[#85FB9A]"
              >
                Back to Dashboard
                <ArrowRight className="h-5 w-5" />
              </Link>

              <Link
                href="/dashboard/escrows"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42] px-8 py-4 text-lg font-semibold text-[#006C52] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                <Wallet className="h-5 w-5" />
                Open Escrows
              </Link>
            </div>

            <p className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
              Need help?{" "}
              <Link href="/dashboard/settings" className="text-[#006C52] underline underline-offset-4">
                Contact Bright Trust
              </Link>
            </p>
          </div>
        </div>
      </main>

      <footer className="flex w-full flex-col items-center justify-between gap-4 border-t border-[#C4C9AF] dark:border-[#2A3550]/15 px-6 py-6 text-xs text-[#747963] dark:text-[#8B97B5] md:flex-row">
        <div className="flex flex-wrap items-center gap-3">
          <span>© 2026 SureDeal Financial</span>
          <span className="h-1 w-1 rounded-full bg-[#C4C9AF]/60" />
          <Link href="/dashboard/settings" className="transition-colors hover:text-[#006C52]">
            Privacy Policy
          </Link>
          <span className="h-1 w-1 rounded-full bg-[#C4C9AF]/60" />
          <Link href="/dashboard/settings" className="transition-colors hover:text-[#006C52]">
            Terms of Service
          </Link>
        </div>
        <div className="flex items-center gap-2 font-mono uppercase tracking-[0.16em]">
          <span className="h-2 w-2 rounded-full bg-[#3ECFA5]" />
          <span>Systems Operational</span>
        </div>
      </footer>
    </div>
  );
}

