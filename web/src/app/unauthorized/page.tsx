import Link from "next/link";
import { Bell, CircleHelp, LockKeyhole, Settings, ShieldCheck, UserCircle2 } from "lucide-react";
import { auth } from "@/lib/auth";
import { hasAdminRole } from "@/lib/rbac";

export default async function UnauthorizedPage() {
  const session = await auth();
  const returnHref = hasAdminRole(session?.user?.role) ? "/dashboard/admin" : "/dashboard";

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#F8FAF3] dark:bg-[#050813] font-body text-[#191C18] dark:text-[#EFF2EB]">
      <nav className="sticky top-0 z-50 flex w-full items-center justify-between bg-[#F8FAF3] dark:bg-[#050813]/80 px-6 py-3 backdrop-blur-2xl">
        <div className="flex items-center gap-4">
          <span className="font-headline text-2xl font-bold tracking-tight">SureDeal</span>
        </div>

        <div className="hidden items-center gap-8 md:flex">
          <Link
            href="/dashboard"
            className="rounded-full px-3 py-1 text-sm font-headline text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
          >
            Dashboard
          </Link>
          <Link
            href="/dashboard/escrows"
            className="rounded-full px-3 py-1 text-sm font-headline text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
          >
            Vault
          </Link>
          <Link
            href="/dashboard/transactions"
            className="rounded-full px-3 py-1 text-sm font-headline text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10"
          >
            Activity
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <button className="rounded-full p-2 text-[#006C52] transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5" />
          </button>
          <button className="rounded-full p-2 text-[#006C52] transition-colors hover:bg-[#C8F542]/10">
            <Settings className="h-5 w-5" />
          </button>
          <div className="ml-2 flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
            <UserCircle2 className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
          </div>
        </div>
      </nav>

      <main className="relative flex flex-1 items-center justify-center px-6 py-12">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute right-[-5%] top-[-10%] h-[40%] w-[40%] rounded-full bg-gradient-to-br from-[#C8F542]/20 to-[#3ECFA5]/10 blur-[100px]" />
          <div className="absolute bottom-[-5%] left-[-5%] h-[30%] w-[30%] rounded-full bg-gradient-to-tr from-[#73FCCF]/20 to-[#C8F542]/10 blur-[80px]" />
        </div>

        <div className="relative w-full max-w-xl">
          <div className="mb-8 flex justify-center">
            <div className="group relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] shadow-2xl">
              <div className="absolute inset-0 bg-gradient-to-br from-amber-100 to-white opacity-60" />
              <LockKeyhole className="relative z-10 h-12 w-12 text-amber-500" />
            </div>
          </div>

          <div className="relative rounded-3xl bg-white dark:bg-[#111A42] p-10 text-center shadow-[0_20px_50px_rgba(0,0,0,0.04)]">
            <h1 className="mb-4 font-headline text-4xl font-extrabold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-5xl">
              Unauthorized Access
            </h1>
            <p className="mx-auto mb-10 max-w-sm text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              You don&apos;t have permission to access this area.
            </p>

            <div className="mb-10 inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-1.5 text-amber-700">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              <span className="font-mono text-xs font-bold tracking-wider">CODE: 403_RESTRICTED</span>
            </div>

            <div className="flex flex-col justify-center gap-4 sm:flex-row">
              <Link
                href={returnHref}
                className="inline-flex items-center justify-center rounded-full bg-[#C8F542] px-8 py-4 text-sm font-headline font-bold text-[#566E00] shadow-lg shadow-[#C8F542]/20 transition-all duration-300 hover:-translate-y-0.5"
              >
                Return to Allowed Area
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-8 py-4 text-sm font-headline font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors duration-300 hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
              >
                Sign In Again
              </Link>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex items-start gap-4 rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227]/60 p-6">
              <ShieldCheck className="mt-1 h-5 w-5 text-[#006C52]" />
              <div>
                <h4 className="text-sm font-headline font-bold text-[#191C18] dark:text-[#EFF2EB]">Institutional Security</h4>
                <p className="mt-1 text-xs leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
                  Our multi-layered role-based access control (RBAC) keeps sensitive data protected.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227]/60 p-6">
              <CircleHelp className="mt-1 h-5 w-5 text-[#006C52]" />
              <div>
                <h4 className="text-sm font-headline font-bold text-[#191C18] dark:text-[#EFF2EB]">Need Help?</h4>
                <p className="mt-1 text-xs leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
                  If you believe this is an error, contact your institutional administrator.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-transparent px-6 py-8 text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]/50">
          Powered by Bright Trust Architecture • Secure Protocol 2.4.0
        </p>
      </footer>
    </div>
  );
}

