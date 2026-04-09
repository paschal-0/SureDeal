import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Check,
  Clock3,
  Handshake,
  Home,
  LayoutDashboard,
  Lock,
  Menu,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { verifyEscrowFundingByReference } from "@/lib/payment-verification";
import { db } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";

export default async function EscrowPaymentVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{
    reference?: string;
    trxref?: string;
    escrowId?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const params = await searchParams;
  const reference = params.reference || params.trxref || "";
  const escrowIdFromQuery = params.escrowId;

  let mode: "success" | "pending" | "error" = "pending";
  let title = "Payment verification in progress.";
  let message = "We could not confirm this payment yet.";
  let subTitle = "Escrow funding pending.";
  let healthLabel = "HEALTH: CHECKING";
  let escrowId: string | undefined = escrowIdFromQuery;
  let amountInKobo = 0;
  let amountCurrency = "NGN";

  if (!reference) {
    mode = "error";
    title = "Missing payment reference";
    message = "Payment reference is required to verify your funding status.";
    subTitle = "Verification failed.";
    healthLabel = "HEALTH: ERROR";
  } else {
    try {
      const result = await verifyEscrowFundingByReference(reference, {
        actorUserId: session.user.id,
        expectedEscrowId: escrowIdFromQuery,
      });
      amountInKobo = result.amount;
      amountCurrency = result.currency || "NGN";
      escrowId = result.escrowId || escrowIdFromQuery;

      if (result.verified) {
        mode = "success";
        title = "Payment confirmed.";
        message = "Your escrow funding has been confirmed successfully.";
        subTitle = "Escrow is funded.";
        healthLabel = "HEALTH: OPTIMAL";
      } else {
        mode = "pending";
        title = "Awaiting provider confirmation.";
        message = `Provider status is "${result.providerStatus}". If you completed payment recently, refresh in a few moments.`;
        subTitle = "Escrow funding pending.";
        healthLabel = "HEALTH: CHECKING";
      }
    } catch (error) {
      mode = "error";
      title = "Verification failed";
      message =
        error instanceof Error
          ? error.message
          : "Unable to verify payment at this time.";
      subTitle = "Escrow funding unavailable.";
      healthLabel = "HEALTH: ERROR";
    }
  }

  const escrow = escrowId
    ? await db.escrow.findFirst({
        where: {
          id: escrowId,
          OR: [{ buyerId: session.user.id }, { sellerId: session.user.id }],
        },
        select: {
          id: true,
          title: true,
          paymentReference: true,
          seller: { select: { name: true, email: true } },
        },
      })
    : null;

  const recipientName = escrow?.seller.name || escrow?.seller.email || "Counterparty";
  const dealRef = escrow?.paymentReference || reference || escrow?.id || "N/A";
  const displayAmount = amountInKobo > 0 ? formatCurrency(amountInKobo, amountCurrency) : "—";

  const outcomeIcon =
    mode === "success" ? (
      <Check className="h-16 w-16 text-[#F8FAF3] md:h-20 md:w-20" />
    ) : mode === "pending" ? (
      <Clock3 className="h-16 w-16 text-[#566E00] md:h-20 md:w-20" />
    ) : (
      <AlertTriangle className="h-16 w-16 text-[#93000A] md:h-20 md:w-20" />
    );

  const outcomeCircleClass =
    mode === "success"
      ? "bg-[#006C52]"
      : mode === "pending"
        ? "bg-[#C8F542]"
        : "bg-[#FFDAD6]";

  const healthDotClass =
    mode === "success" ? "bg-[#3ECFA5]" : mode === "pending" ? "bg-[#ABD61F]" : "bg-[#BA1A1A]";

  const primaryHref =
    mode === "success"
      ? escrow?.id
        ? `/dashboard/escrows/${escrow.id}`
        : "/dashboard/escrows"
      : `/escrow/payment/verify?reference=${encodeURIComponent(reference)}${escrowId ? `&escrowId=${encodeURIComponent(escrowId)}` : ""}`;

  const primaryLabel = mode === "success" ? "View Escrow" : "Refresh Status";

  const headingColor =
    mode === "error" ? "text-[#93000A]" : "text-[#191C18] dark:text-[#EFF2EB]";

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-[10%] -top-[20%] h-[60%] w-[60%] rounded-full bg-[#C8F542]/20 blur-[120px]" />
        <div className="absolute -right-[5%] top-[40%] h-[40%] w-[40%] rounded-full bg-[#73FCCF]/20 blur-[100px]" />
      </div>

      <main className="mx-auto flex w-full max-w-2xl flex-col items-center px-6 py-12 text-center">
        <div className="group relative mb-12">
          <div className="absolute inset-0 rounded-full bg-gradient-to-br from-[#C8F542] to-[#73FCCF] opacity-20 blur-3xl transition-opacity duration-500 group-hover:opacity-30" />

          <div className="relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-[2rem] bg-white dark:bg-[#111A42] shadow-sm md:h-40 md:w-40">
            <div className="absolute inset-0 opacity-15 [background:radial-gradient(at_10%_20%,#c8f542_0px,transparent_50%),radial-gradient(at_90%_80%,#3ecfa5_0px,transparent_50%)]" />
            <div className={`relative flex h-16 w-16 items-center justify-center rounded-full md:h-20 md:w-20 ${outcomeCircleClass}`}>
              {outcomeIcon}
            </div>
          </div>

          <div className="absolute -right-8 -top-4 flex items-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/70 px-4 py-2 shadow-sm backdrop-blur-md">
            <span className={`h-2 w-2 rounded-full ${healthDotClass}`} />
            <span className="font-mono text-xs font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB]">{healthLabel}</span>
          </div>
        </div>

        <header className="mb-12 space-y-4">
          <h1 className={`font-headline text-5xl font-extrabold tracking-tighter md:text-6xl ${headingColor}`}>
            {title}
          </h1>
          <p className="mx-auto max-w-md text-2xl font-medium leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-4xl">
            {subTitle}
          </p>
          <p className="mx-auto max-w-xl text-base text-[#747963] dark:text-[#8B97B5]">{message}</p>
        </header>

        <section className="relative mb-12 w-full overflow-hidden rounded-3xl bg-white dark:bg-[#111A42]/80 p-8 backdrop-blur-xl">
          <div className="absolute right-4 top-4 opacity-[0.04]">
            <svg width="60" height="60" viewBox="0 0 60 60" fill="currentColor">
              <circle cx="2" cy="2" r="2" />
              <circle cx="22" cy="2" r="2" />
              <circle cx="42" cy="2" r="2" />
              <circle cx="2" cy="22" r="2" />
              <circle cx="22" cy="22" r="2" />
              <circle cx="42" cy="22" r="2" />
              <circle cx="2" cy="42" r="2" />
              <circle cx="22" cy="42" r="2" />
              <circle cx="42" cy="42" r="2" />
            </svg>
          </div>

          <div className="flex flex-col gap-6">
            <div className="flex items-end justify-between border-b border-[#C4C9AF] dark:border-[#2A3550]/20 pb-4">
              <span className="text-sm font-semibold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Amount Verified
              </span>
              <span className="font-ledger text-5xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-3xl">
                {displayAmount}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-8 text-left">
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Deal ID</span>
                <p className="font-ledger text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB] break-all">{dealRef}</p>
              </div>
              <div className="space-y-1 text-right">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Recipient</span>
                <p className="text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]">{recipientName}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="w-full space-y-4">
          <Link
            href={primaryHref}
            className="block w-full rounded-full bg-gradient-to-r from-[#C8F542] to-[#73FCCF] py-5 font-headline text-lg font-bold text-[#566E00] shadow-lg shadow-[#C8F542]/20 transition-all duration-300 hover:scale-[1.02] active:scale-95"
          >
            {primaryLabel}
          </Link>

          <div className="flex flex-col gap-4 md:flex-row">
            <Link
              href="/dashboard/transactions"
              className="group flex flex-1 items-center justify-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] py-4 font-body font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
            >
              <ReceiptText className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              View Transactions
            </Link>
            <Link
              href="/dashboard"
              className="group flex flex-1 items-center justify-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] py-4 font-body font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
            >
              <LayoutDashboard className="h-5 w-5 transition-transform group-hover:-translate-x-1" />
              Back to Dashboard
            </Link>
          </div>
        </div>

        <footer className="mt-16 flex flex-wrap items-center justify-center gap-8 opacity-50">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4" />
            <span className="text-[10px] font-bold uppercase tracking-[0.2em]">End-to-End Encryption</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Bank-Grade Security</span>
          </div>
        </footer>
      </main>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/80 px-6 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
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
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>

      <div className="pointer-events-none fixed left-0 top-1/2 hidden -translate-y-1/2 -rotate-90 origin-left select-none lg:block">
        <span className="font-headline text-[120px] font-black leading-none tracking-tighter text-[#191C18] dark:text-[#EFF2EB]/[0.02]">
          VERIFIED
        </span>
      </div>
    </div>
  );
}


