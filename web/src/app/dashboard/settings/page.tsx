import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import { hasAdminRole } from "@/lib/rbac";
import { Bell, Handshake, Home, Menu, Settings, UserCircle2 } from "lucide-react";
import { SettingsForm } from "./form-client";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const isAdmin = hasAdminRole(session.user.role);

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      bio: true,
      email: true,
      phone: true,
      role: true,
      kycStatus: true,
      mfaEnabled: true,
      bankName: true,
      bankCode: true,
      bankAccountNo: true,
      bankAccountName: true,
    },
  });

  const notificationPreferences = await db.notificationPreference.findUnique({
    where: { userId: session.user.id },
    select: {
      inAppEnabled: true,
      emailEnabled: true,
      smsEnabled: true,
      pushEnabled: true,
    },
  });

  if (!user) redirect("/session-expired");

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8 md:gap-12">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</span>
            <div className="hidden items-center gap-8 md:flex">
              <Link
                href="/dashboard"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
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
            <Link href="/dashboard/notifications">
              <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
            </Link>
            <Link href="/dashboard/settings" className="border-b-2 border-[#C8F542] pb-0.5">
              <Settings className="h-5 w-5 text-[#006C52]" />
            </Link>
            {!isAdmin ? (
              <Link
                href="/dashboard/escrows/new"
                className="hidden rounded-full bg-[#C8F542] px-6 py-2.5 text-sm font-bold text-[#566E00] transition-transform hover:scale-100 active:scale-95 sm:inline-flex"
              >
                Create Deal
              </Link>
            ) : null}
            <Link
              href="/dashboard/settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E2430] text-sm font-bold text-white ring-2 ring-[#C8F542]"
              aria-label="Open account settings"
            >
              {session.user.name?.[0] ? (
                session.user.name[0].toUpperCase()
              ) : (
                <UserCircle2 className="h-5 w-5" />
              )}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-screen-xl px-4 py-8 sm:px-6 md:py-20">
        <SettingsForm
          user={{
            ...user,
            bankAccountNo: decryptNullable(user.bankAccountNo),
            bankAccountName: decryptNullable(user.bankAccountName),
          }}
          notificationPreferences={
            notificationPreferences ?? {
              inAppEnabled: true,
              emailEnabled: true,
              smsEnabled: false,
              pushEnabled: false,
            }
          }
        />
      </main>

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
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Deals</span>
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
          className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
        </Link>
      </nav>
    </div>
  );
}


