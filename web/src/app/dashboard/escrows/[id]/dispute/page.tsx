import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";
import { EscrowStatus } from "@prisma/client";
import { Bell, CircleAlert, Handshake, Home, Menu, Settings } from "lucide-react";
import { DisputeForm } from "./form-client";

const DISPUTABLE_STATUSES: EscrowStatus[] = [EscrowStatus.FUNDED, EscrowStatus.DELIVERED];

function statusLabel(status: EscrowStatus) {
  if (status === EscrowStatus.DELIVERED) return "In Inspection";
  if (status === EscrowStatus.FUNDED) return "Funded";
  return status.replaceAll("_", " ");
}

export default async function DisputePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const { id } = await params;

  const escrow = await db.escrow.findUnique({
    where: { id },
    include: {
      buyer: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true, email: true } },
    },
  });

  if (!escrow) redirect("/dashboard/escrows");

  const isParticipant = escrow.buyerId === session.user.id || escrow.sellerId === session.user.id;
  if (!isParticipant) redirect("/dashboard/escrows");

  if (!DISPUTABLE_STATUSES.includes(escrow.status)) {
    redirect(`/dashboard/escrows/${id}`);
  }

  const isBuyer = escrow.buyerId === session.user.id;
  const counterparty = isBuyer ? escrow.seller : escrow.buyer;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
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
              className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
            >
              Disputes
            </Link>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <Link href="/dashboard/notifications">
              <Bell className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]/60" />
            </Link>
            <Link href="/dashboard/settings">
              <Settings className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]/60" />
            </Link>
            <Link
              href="/dashboard/settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E2430] text-sm font-bold text-white"
            >
              {(session.user.name?.[0] || "U").toUpperCase()}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto flex max-w-screen-xl flex-col gap-8 px-4 py-8 sm:px-6 md:flex-row md:gap-12 md:py-20">
        <aside className="flex w-full flex-col gap-8 md:w-1/3">
          <div>
            <h1 className="font-headline text-3xl font-extrabold leading-tight tracking-tighter sm:text-4xl md:text-5xl">
              Dispute
              <br />
              <span className="text-[#006C52]">Resolution</span>
            </h1>
            <p className="mt-4 leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              We act as a neutral third-party to ensure fairness. Provide clear, concise information
              to help our mediators understand the situation.
            </p>
          </div>

          <div className="relative flex flex-col gap-6 overflow-hidden rounded-[28px] bg-[#F2F4ED] p-5 dark:bg-[#0B1227] sm:p-8">
            <div className="pointer-events-none absolute right-4 top-4 flex gap-2 opacity-20">
              <span className="h-1.5 w-1.5 rounded-full bg-[#191C18]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#191C18]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#191C18]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#191C18]" />
            </div>

            <div>
              <span className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Escrow Reference
              </span>
              <p className="mt-1 font-mono text-2xl font-bold sm:text-3xl md:text-4xl">
                {(escrow.paymentReference || escrow.id).slice(0, 14).toUpperCase()}
              </p>
            </div>

            <div>
              <span className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Transaction Subject
              </span>
              <p className="mt-1 break-words text-lg font-semibold sm:text-xl md:text-2xl">{escrow.title}</p>
            </div>

            <div>
              <span className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Escrow Value
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-[#006E2D] sm:text-3xl md:text-4xl">
                  {formatCurrency(escrow.amount, escrow.currency).replace(escrow.currency, "").trim()}
                </span>
                <span className="font-mono text-sm font-bold text-[#444935] dark:text-[#9EA8CC]">{escrow.currency}</span>
              </div>
            </div>

            <div className="space-y-3 border-t border-[#C4C9AF] dark:border-[#2A3550]/40 pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#444935] dark:text-[#9EA8CC]">Seller</span>
                <span className="font-semibold">{counterparty.name || counterparty.email}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#444935] dark:text-[#9EA8CC]">Status</span>
                <span className="rounded-full bg-[#85FB9A] px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-[#007431]">
                  {statusLabel(escrow.status)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-[28px] border-l-4 border-[#BA1A1A] bg-[#FFDAD6]/55 p-6">
            <div className="flex items-start gap-3">
              <CircleAlert className="mt-0.5 h-5 w-5 text-[#BA1A1A]" />
              <p className="text-sm font-medium leading-snug text-[#93000A]">
                Warning: Only open disputes for unresolved delivery issues or significant item
                discrepancies. False claims may lead to account suspension.
              </p>
            </div>
          </div>
        </aside>

        <section className="w-full md:w-2/3">
          <DisputeForm escrowId={id} />
        </section>
      </main>

      <div className="fixed bottom-32 right-12 hidden items-center gap-4 rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] p-4 shadow-xl lg:flex">
        <div className="h-12 w-12 flex-shrink-0 rounded-full bg-gradient-to-tr from-[#3ECFA5]/60 to-[#C8F542]/60" />
        <div>
          <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">System Health</p>
          <p className="font-mono text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]">Mediators Online: 14</p>
        </div>
      </div>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] bg-white px-4 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl dark:border-[#2A3550]/20 dark:bg-[#111A42]/80 md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Home className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


