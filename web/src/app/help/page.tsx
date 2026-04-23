import Link from "next/link";

export default function HelpPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-20">
      <h1 className="text-4xl font-black tracking-tight">Help Center</h1>
      <p className="mt-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
        Need help with onboarding, KYC, escrow funding, disputes, or payouts? Reach support at
        <a className="ml-1 font-semibold text-[#006C52]" href="mailto:support@suredeal.com">
          support@suredeal.com
        </a>.
      </p>
      <div className="mt-8 grid gap-4">
        <Link href="/legal/terms" className="rounded-xl border p-4">Terms of Service</Link>
        <Link href="/legal/privacy" className="rounded-xl border p-4">Privacy Policy</Link>
        <Link href="/contact" className="rounded-xl border p-4">Contact Sales</Link>
      </div>
    </main>
  );
}
