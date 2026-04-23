import Link from "next/link";
import {
  AtSign,
  Banknote,
  Bell,
  Gavel,
  Handshake,
  Home,
  Link2,
  Lock,
  Menu,
  ReceiptText,
  ScrollText,
  Shield,
  ShieldCheck,
  Zap,
} from "lucide-react";

const productLinks = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Fees", href: "/help" },
  { label: "API for Developers", href: "/help" },
  { label: "Enterprise", href: "/contact" },
];
const resourceLinks = [
  { label: "Help Center", href: "/help" },
  { label: "Dispute Resolution", href: "/help" },
  { label: "Privacy Policy", href: "/legal/privacy" },
  { label: "Terms of Service", href: "/legal/terms" },
];

export default function LandingPage() {
  return (
    <div className="overflow-x-hidden bg-[#F8FAF3] dark:bg-[#050813] pb-28 font-body text-[#191C18] dark:text-[#EFF2EB] dark:bg-[#050813] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl dark:border-[#2A3550]/40 dark:bg-[#0B1227]/75">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-6 py-4 md:px-8">
          <div className="font-headline text-2xl font-black tracking-tighter">SureDeal</div>

          <div className="hidden items-center gap-8 md:flex">
            <Link
              className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors duration-300 hover:text-[#006C52] dark:text-[#EFF2EB]/70 dark:hover:text-[#73FCCF]"
              href="/auth/login"
            >
              Dashboard
            </Link>
            <Link
              className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors duration-300 hover:text-[#006C52] dark:text-[#EFF2EB]/70 dark:hover:text-[#73FCCF]"
              href="/auth/login"
            >
              Escrows
            </Link>
            <Link
              className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors duration-300 hover:text-[#006C52] dark:text-[#EFF2EB]/70 dark:hover:text-[#73FCCF]"
              href="/auth/login"
            >
              Disputes
            </Link>
          </div>

          <div className="flex items-center gap-2 md:gap-4">
            <button
              aria-label="Notifications"
              className="rounded-full p-2 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#EDEFE8] dark:bg-[#111A42] dark:text-[#9EA8CC] dark:hover:bg-[#121A2F]"
              type="button"
            >
              <Bell className="h-4 w-4" />
            </button>
            <Link
              className="rounded-full bg-[#C8F542] px-4 py-2.5 text-xs font-bold text-[#191C18] dark:text-[#EFF2EB] transition-all duration-300 hover:bg-[#B8E539] dark:shadow-lg dark:shadow-[#C8F542]/20 md:px-6 md:text-sm"
              href="/auth/login"
            >
              Create Deal
            </Link>
          </div>
        </div>
      </nav>

      <main className="bg-[#F8FAF3] dark:bg-[#050813] bg-[radial-gradient(at_0%_0%,hsla(75,87%,85%,0.3)_0,transparent_50%),radial-gradient(at_100%_100%,hsla(162,70%,90%,0.3)_0,transparent_50%)] dark:bg-[#050813] dark:bg-[radial-gradient(at_0%_0%,rgba(47,71,217,0.26)_0,transparent_45%),radial-gradient(at_100%_0%,rgba(83,100,255,0.22)_0,transparent_45%),radial-gradient(at_70%_100%,rgba(62,70,120,0.22)_0,transparent_55%)]">
        <section className="relative flex min-h-[calc(100vh-76px)] items-center overflow-hidden px-6 pb-16 pt-16 md:pb-20 md:pt-20">
          <div className="mx-auto flex w-full max-w-7xl flex-col items-center gap-20 md:flex-row">
            <div className="flex-1 text-left">
              <h1 className="mb-8 font-headline text-5xl font-extrabold leading-[1.1] tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-7xl">
                Secure Every Deal with <span className="text-[#006C52] dark:text-[#73FCCF]">Smart Escrow</span>
              </h1>
              <p className="mb-10 max-w-xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-xl">
                Buyer funds are protected until delivery is confirmed. Experience the new standard
                for trust in peer-to-peer commerce.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link
                  className="rounded-full bg-gradient-to-br from-[#C8F542] to-[#73FCCF] px-8 py-4 text-lg font-extrabold text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/20 transition-transform hover:scale-105 dark:shadow-[#73FCCF]/20"
                  href="/auth/register"
                >
                  Start Protected Deal
                </Link>
                <a
                  className="rounded-full border border-[#C4C9AF] dark:border-[#2A3550] bg-white dark:bg-[#111A42] px-8 py-4 text-lg font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:border-[#2A3550] dark:bg-[#111A42] dark:text-[#EFF2EB] dark:hover:bg-[#171F3D]"
                  href="#how-it-works"
                >
                  See How It Works
                </a>
              </div>
            </div>

            <div className="relative w-full flex-1 md:max-w-[560px]">
              <div className="absolute -right-10 -top-10 h-64 w-64 rounded-full bg-[#C8F542]/30 blur-3xl dark:bg-[#5364FF]/25" />
              <div className="relative rounded-[24px] border border-[#C4C9AF] dark:border-[#2A3550]/25 bg-white dark:bg-[#111A42] p-8 shadow-2xl shadow-[#191C18]/5 dark:border-[#2A3550] dark:bg-[#111A42] dark:shadow-[#000000]/40 md:p-10">
                <div className="mb-8 flex items-center justify-between">
                  <span className="font-label text-xs uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]">
                    Active Escrow
                  </span>
                  <span className="rounded-full bg-[#73FCCF]/30 px-3 py-1 font-ledger text-sm text-[#006C52] dark:bg-[#24385F] dark:text-[#73FCCF]">
                    #4829-SD
                  </span>
                </div>
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#85FB9A]">
                      <Banknote className="h-5 w-5 text-[#007431]" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]">Escrow Deposit</p>
                      <p className="font-ledger text-xl font-bold">₦12,450.00</p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4 dark:bg-[#171F3D]">
                    <div className="mb-2 flex justify-between text-sm">
                      <span className="text-[#444935] dark:text-[#9EA8CC]">
                        Status: <strong className="text-[#191C18] dark:text-[#EFF2EB]">Funds Secured</strong>
                      </span>
                      <span className="text-[#444935] dark:text-[#9EA8CC]">92% Confidence</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] dark:bg-[#2A3550]">
                      <div className="h-full w-[92%] bg-gradient-to-br from-[#C8F542] to-[#73FCCF]" />
                    </div>
                  </div>
                </div>
                <div className="mt-8 flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full border-2 border-white bg-[#E1E3DD] dark:bg-[#1B2540] dark:border-[#111A42] dark:bg-[#2A3550]" />
                  <div className="-ml-4 h-8 w-8 rounded-full border-2 border-white bg-[#E1E3DD] dark:bg-[#1B2540] dark:border-[#111A42] dark:bg-[#2A3550]" />
                  <div className="ml-2">
                    <span className="text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">Verified Parties Involved</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#F2F4ED] dark:bg-[#0B1227]/50 px-6 py-14 dark:bg-[#0B1227]/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-12 opacity-80 md:justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-7 w-7 text-[#006E2D] dark:text-[#73FCCF]" />
              <span className="font-headline text-xl font-bold tracking-tight">Escrow-backed</span>
            </div>
            <div className="flex items-center gap-3">
              <Gavel className="h-7 w-7 text-[#006E2D] dark:text-[#73FCCF]" />
              <span className="font-headline text-xl font-bold tracking-tight">Dispute workflow</span>
            </div>
            <div className="flex items-center gap-3">
              <ScrollText className="h-7 w-7 text-[#006E2D] dark:text-[#73FCCF]" />
              <span className="font-headline text-xl font-bold tracking-tight">Audit trail</span>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-6 py-24 md:py-32" id="how-it-works">
          <div className="mb-20 max-w-2xl">
            <h2 className="mb-6 font-headline text-4xl font-extrabold">
              Simple, Secure, <span className="text-[#006E2D] dark:text-[#73FCCF]">Certain.</span>
            </h2>
            <p className="text-lg text-[#444935] dark:text-[#9EA8CC]">
              We&apos;ve removed the friction and the fear from private transactions. Here&apos;s
              how SureDeal protects your assets.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="group relative overflow-hidden rounded-[24px] bg-white dark:bg-[#111A42] p-10 dark:bg-[#111A42] md:col-span-7">
              <div className="absolute right-0 top-0 p-8 opacity-5">
                <ReceiptText className="h-20 w-20" />
              </div>
              <span className="mb-4 block font-ledger text-xs font-bold text-[#006C52] dark:text-[#73FCCF]">01 / DEPOSIT</span>
              <h3 className="mb-4 font-headline text-3xl font-bold">Create &amp; Fund</h3>
              <p className="max-w-md text-[#444935] dark:text-[#9EA8CC]">
                Initialize a deal in seconds. The buyer deposits funds into a neutral SureDeal
                vault. Both parties receive an immutable digital receipt.
              </p>
            </div>

            <div className="rounded-[24px] bg-[#F2F4ED] dark:bg-[#0B1227] p-10 dark:bg-[#171F3D] md:col-span-5">
              <span className="mb-4 block font-ledger text-xs font-bold text-[#006C52] dark:text-[#73FCCF]">02 / VERIFY</span>
              <h3 className="mb-4 font-headline text-3xl font-bold">Milestone Check</h3>
              <p className="text-[#444935] dark:text-[#9EA8CC]">
                Track delivery or service completion in real-time. Our system handles the
                proof-of-service documentation automatically.
              </p>
            </div>

            <div className="rounded-[24px] bg-[#85FB9A]/30 p-10 dark:bg-[#1A2A3A] md:col-span-5">
              <span className="mb-4 block font-ledger text-xs font-bold text-[#006C52] dark:text-[#73FCCF]">03 / RELEASE</span>
              <h3 className="mb-4 font-headline text-3xl font-bold">Instant Payout</h3>
              <p className="text-[#444935] dark:text-[#9EA8CC]">
                Once conditions are met, funds are released instantly to the seller. Fast,
                automated, and irreversible.
              </p>
            </div>

            <div className="group relative overflow-hidden rounded-[24px] bg-white dark:bg-[#111A42] p-10 dark:bg-[#111A42] md:col-span-7">
              <div className="absolute inset-0 bg-gradient-to-br from-[#C8F542] to-[#73FCCF] opacity-0 transition-opacity duration-500 group-hover:opacity-5" />
              <span className="mb-4 block font-ledger text-xs font-bold text-[#006C52] dark:text-[#73FCCF]">04 / RESOLVE</span>
              <h3 className="mb-4 font-headline text-3xl font-bold">Built-in Mediation</h3>
              <p className="max-w-md text-[#444935] dark:text-[#9EA8CC]">
                In the rare case of a dispute, our arbitration experts step in using the
                pre-defined deal terms as the single source of truth.
              </p>
            </div>
          </div>
        </section>

        <section className="relative bg-white dark:bg-[#111A42] px-6 py-24 dark:bg-[#0C1530] md:py-32">
          <div className="mx-auto flex max-w-7xl flex-col items-center gap-16 md:flex-row md:gap-24">
            <div className="order-2 flex-1 md:order-1">
              <img
                alt="Digital Trust"
                className="aspect-square w-full rounded-[24px] object-cover shadow-2xl"
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuD7valKIdH8qpgkJHLoj0_iQl7rapCh2d8ixTY7dcr1siwMwJWWSmtbhHM5JFLBkTDN9MFmQIk2tk7ems5J6z2CBvbfaLlFra3X5-NJiKRDEDANlJ4GyjGMzLZ-5xpe-tXvOG-hx6VR8ZFeGtFIp-ZOrYH0brL1rZ_rpigMUsGdz67yXu4Ft8nWYNOOl1i_E6YaOKG1EAtVkKL8KnuKTE4RbZiuo5h5jbFimyaxqWBqZ3NsQ9p9hm5pOY76BUrvdupv_amzOYT5pow"
              />
            </div>

            <div className="order-1 flex-1 md:order-2">
              <h2 className="mb-8 font-headline text-4xl font-extrabold leading-tight">
                Why Smart Sellers and Savvy Buyers Choose SureDeal
              </h2>
              <ul className="space-y-10">
                <li className="flex gap-6">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#C8F542]/40">
                    <Shield className="h-5 w-5 text-[#566E00]" />
                  </div>
                  <div>
                    <h4 className="mb-2 font-headline text-xl font-bold">Zero Fraud Guarantee</h4>
                    <p className="text-[#444935] dark:text-[#9EA8CC]">
                      We hold funds until you confirm satisfaction. No more chargebacks, no more
                      ghosting.
                    </p>
                  </div>
                </li>
                <li className="flex gap-6">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#73FCCF]/40">
                    <Zap className="h-5 w-5 text-[#007459]" />
                  </div>
                  <div>
                    <h4 className="mb-2 font-headline text-xl font-bold">
                      Institutional Grade Speed
                    </h4>
                    <p className="text-[#444935] dark:text-[#9EA8CC]">
                      Automated release protocols ensure that money moves as fast as trust is
                      built.
                    </p>
                  </div>
                </li>
                <li className="flex gap-6">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#85FB9A]/40">
                    <ReceiptText className="h-5 w-5 text-[#007431]" />
                  </div>
                  <div>
                    <h4 className="mb-2 font-headline text-xl font-bold">Transparent Audit Trail</h4>
                    <p className="text-[#444935] dark:text-[#9EA8CC]">
                      Every action, chat, and milestone is recorded on a private ledger for total
                      accountability.
                    </p>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section className="relative overflow-hidden px-6 py-24 text-center md:py-40">
          <div className="absolute inset-0 -z-10 bg-[#F8FAF3] dark:bg-[#050813] bg-[radial-gradient(at_0%_0%,hsla(75,87%,85%,0.3)_0,transparent_50%),radial-gradient(at_100%_100%,hsla(162,70%,90%,0.3)_0,transparent_50%)] dark:bg-[#050813] dark:bg-[radial-gradient(at_0%_0%,rgba(47,71,217,0.26)_0,transparent_45%),radial-gradient(at_100%_0%,rgba(83,100,255,0.22)_0,transparent_45%),radial-gradient(at_70%_100%,rgba(62,70,120,0.22)_0,transparent_55%)]" />
          <div className="mx-auto max-w-4xl rounded-[3rem] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/80 p-10 shadow-2xl backdrop-blur-xl dark:border-[#2A3550] dark:bg-[#111A42]/85 md:p-16">
            <h2 className="mb-6 font-headline text-4xl font-extrabold tracking-tight md:text-5xl">
              Ready to Close Your Next Deal?
            </h2>
            <p className="mx-auto mb-12 max-w-2xl text-lg text-[#444935] dark:text-[#9EA8CC] md:text-xl">
              Join thousands of professionals securing high-value transactions with the power of
              SureDeal.
            </p>
            <div className="flex flex-col justify-center gap-6 md:flex-row">
              <Link
                className="rounded-full bg-gradient-to-br from-[#C8F542] to-[#73FCCF] px-12 py-5 text-xl font-extrabold text-[#191C18] dark:text-[#EFF2EB] shadow-xl shadow-[#C8F542]/30 transition-transform hover:scale-105"
                href="/auth/register"
              >
                Start Protected Deal
              </Link>
              <Link
                className="rounded-full bg-[#EDEFE8] dark:bg-[#111A42] px-12 py-5 text-xl font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E1E3DD] dark:bg-[#1B2540] dark:bg-[#171F3D] dark:text-[#EFF2EB] dark:hover:bg-[#243152]"
                href="/contact"
              >
                Talk to Sales
              </Link>
            </div>

            <div className="mt-12 flex items-center justify-center gap-8 opacity-60">
              <div className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5" />
                <span className="font-ledger text-[10px] font-bold uppercase tracking-widest">
                  SSL Encrypted
                </span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="font-ledger text-[10px] font-bold uppercase tracking-widest">
                  KYC Ready
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#E1E3DD] dark:bg-[#1B2540] px-8 py-16 dark:border-[#2A3550] dark:bg-[#0B1227] md:py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 md:grid-cols-4">
          <div>
            <div className="mb-6 font-headline text-2xl font-black tracking-tighter">SureDeal</div>
            <p className="text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              The next-generation escrow platform for the modern economy. Built on trust, powered
              by intelligence.
            </p>
          </div>

          <div>
            <h5 className="mb-6 font-headline font-bold">Product</h5>
            <ul className="space-y-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
              {productLinks.map((item) => (
                <li key={item.label}>
                  <Link className="transition-colors hover:text-[#006C52] dark:hover:text-[#73FCCF]" href={item.href}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h5 className="mb-6 font-headline font-bold">Resources</h5>
            <ul className="space-y-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
              {resourceLinks.map((item) => (
                <li key={item.label}>
                  <Link className="transition-colors hover:text-[#006C52] dark:hover:text-[#73FCCF]" href={item.href}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h5 className="mb-6 font-headline font-bold">Connect</h5>
            <div className="flex gap-4">
              <Link
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDEFE8] dark:bg-[#111A42] transition-colors hover:bg-[#C8F542] dark:bg-[#171F3D] dark:hover:bg-[#73FCCF]/40"
                href="/contact"
              >
                <Link2 className="h-4 w-4" />
              </Link>
              <a
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDEFE8] dark:bg-[#111A42] transition-colors hover:bg-[#C8F542] dark:bg-[#171F3D] dark:hover:bg-[#73FCCF]/40"
                href="mailto:support@suredeal.com"
              >
                <AtSign className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-16 flex max-w-7xl items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-8 font-ledger text-[10px] uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] dark:border-[#2A3550] dark:text-[#9EA8CC]">
          <span>&copy; 2024 SureDeal Escrow Ltd.</span>
          <span className="hidden md:inline">Precision Finance Grade UI</span>
        </div>
      </footer>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/70 px-6 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl dark:border-[#2A3550]/50 dark:bg-[#0B1227]/80 dark:shadow-[0_-10px_40px_rgba(0,0,0,0.35)] md:hidden">
        <Link
          className="-mt-10 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90 dark:shadow-[#73FCCF]/20"
          href="/"
        >
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90 dark:text-[#EFF2EB]/50"
          href="/auth/login"
        >
          <Handshake className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90 dark:text-[#EFF2EB]/50"
          href="/auth/login"
        >
          <Bell className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90 dark:text-[#EFF2EB]/50"
          href="/auth/login"
        >
          <Menu className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


