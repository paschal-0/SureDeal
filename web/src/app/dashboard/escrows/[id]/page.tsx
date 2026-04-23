import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  computeEscrowFundingAmountKobo,
  computeEscrowPayoutAmountKobo,
} from "@/lib/escrow-pricing";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import {
  Bell,
  Check,
  Clock3,
  Download,
  FileText,
  Gavel,
  Handshake,
  Home,
  Menu,
  Search,
  Shield,
  ShieldCheck,
  Truck,
  Verified,
} from "lucide-react";
import { EscrowActions, type EscrowActionKey } from "./actions-client";
import { EscrowNotes } from "./escrow-notes";
import { EvidenceUploader } from "./evidence-uploader";
import { StageEvidenceUploader } from "./stage-evidence-uploader";
import { PrintInvoiceButton } from "./print-invoice-button";
import { DisputeThreadClient } from "@/app/dashboard/_components/dispute-thread-client";
import { getDisputeThreadState } from "@/lib/dispute-thread";
import { EscrowStatus } from "@prisma/client";

function getProgressIndex(status: EscrowStatus) {
  if (status === EscrowStatus.CREATED) return 0;
  if (status === EscrowStatus.AWAITING_PAYMENT) return 2;
  if (status === EscrowStatus.FUNDED) return 2;
  if (status === EscrowStatus.DELIVERED) return 3;
  if (
    status === EscrowStatus.COMPLETED ||
    status === EscrowStatus.SETTLED ||
    status === EscrowStatus.RESOLVED_RELEASE ||
    status === EscrowStatus.RESOLVED_REFUND ||
    status === EscrowStatus.REFUNDED
  ) {
    return 4;
  }
  if (status === EscrowStatus.DISPUTED) return 3;
  return 1;
}

function formatDateLabel(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(value);
}

export default async function EscrowDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const { id } = await params;
  const userId = session.user.id;
  const isAdmin = hasAdminPermission(session.user.role, "ESCROW_GLOBAL_READ");

  const escrow = await db.escrow.findUnique({
    where: { id },
    include: {
      buyer: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true, email: true } },
      disputes: {
        include: {
          openedBy: { select: { name: true } },
          messages: {
            include: {
              author: { select: { id: true, name: true, email: true } },
            },
            orderBy: { createdAt: "asc" },
            take: 120,
          },
          events: {
            include: {
              actor: { select: { id: true, name: true, email: true } },
            },
            orderBy: { createdAt: "asc" },
            take: 220,
          },
          evidence: {
            include: { uploadedBy: { select: { name: true, email: true } } },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      stageEvidence: {
        include: { uploadedBy: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
      transactions: {
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
      },
      notes: {
        include: { author: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  });

  if (!escrow) redirect("/dashboard/escrows");
  if (escrow.buyerId !== userId && escrow.sellerId !== userId && !isAdmin) redirect("/dashboard/escrows");

  const isBuyer = escrow.buyerId === userId;
  const isSeller = escrow.sellerId === userId;
  const counterparty = isBuyer ? escrow.seller : escrow.buyer;

  const [sellerCompletedCount] = await Promise.all([
    db.escrow.count({
      where: {
        sellerId: escrow.sellerId,
        status: { in: [EscrowStatus.COMPLETED, EscrowStatus.SETTLED] },
      },
    }),
  ]);

  const buyerTotalPayment = computeEscrowFundingAmountKobo({
    amountKobo: escrow.amount,
    feeKobo: escrow.fee,
    feePayer: escrow.feePayer,
  });
  const sellerPayout = computeEscrowPayoutAmountKobo({
    amountKobo: escrow.amount,
    feeKobo: escrow.fee,
    feePayer: escrow.feePayer,
  });

  const progressSteps = [
    { label: "Initiated", icon: Check },
    { label: "Signed", icon: Check },
    { label: "Funding", icon: Clock3 },
    { label: "Delivery", icon: Truck },
    { label: "Payout", icon: Verified },
  ];
  const progressIndex = getProgressIndex(escrow.status);
  const progressPercent = (progressIndex / (progressSteps.length - 1)) * 100;
  const disputeOpenStatuses: EscrowStatus[] = [EscrowStatus.FUNDED, EscrowStatus.DELIVERED];
  const canOpenDispute =
    (isBuyer || isSeller) &&
    disputeOpenStatuses.includes(escrow.status);

  const evidenceFiles = [
    ...escrow.stageEvidence.map((evidence) => ({
      id: evidence.id,
      fileName: evidence.fileName,
      fileType: evidence.fileType,
      source: "ESCROW_STAGE" as const,
      href: `/api/escrows/${escrow.id}/evidence/${evidence.id}/download`,
      badge: evidence.captureStage.replaceAll("_", " "),
    })),
    ...escrow.disputes.flatMap((dispute) =>
      dispute.evidence.map((evidence) => ({
        id: evidence.id,
        fileName: evidence.fileName,
        fileType: evidence.fileType,
        source: "DISPUTE" as const,
        href: `/api/disputes/${dispute.id}/evidence/${evidence.id}/download`,
        badge: "DISPUTE",
      }))
    ),
  ];

  const headerActions: EscrowActionKey[] = ["pay", "fund", "deliver", "confirm"];
  const payoutActions: EscrowActionKey[] = ["confirm", "settle", "refund"];
  const disputeActions: EscrowActionKey[] = ["dispute"];
  const latestDispute = escrow.disputes[0];
  const latestDisputeThread = latestDispute
    ? await getDisputeThreadState({
        disputeId: latestDispute.id,
        viewerId: userId,
        viewerRole: session.user.role,
      })
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</span>
            <div className="hidden items-center gap-6 md:flex">
              <Link
                href="/dashboard"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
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
            <div className="hidden items-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 md:flex">
              <Search className="h-4 w-4 text-[#444935] dark:text-[#9EA8CC]" />
              <input
                className="w-48 border-none bg-transparent text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
                placeholder="Search transactions..."
                type="text"
              />
            </div>
            <Link href="/dashboard/notifications">
              <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
            </Link>
            {!isAdmin ? (
              <Link
                href="/dashboard/escrows/new"
                className="hidden rounded-full bg-[#C8F542] px-6 py-2.5 text-sm font-bold text-[#566E00] md:inline-flex"
              >
                Create Deal
              </Link>
            ) : null}
            <Link
              href="/dashboard/settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0A2442] text-sm font-bold text-white ring-2 ring-[#C8F542]"
            >
              {(session.user.name?.[0] || "U").toUpperCase()}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto flex max-w-screen-2xl flex-col gap-8 px-4 py-8 sm:px-6 md:gap-12 md:px-8 md:py-12">
        <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-[#73FCCF]/35 px-3 py-1 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#007459]">
                Transaction Active
              </span>
              <span className="font-mono text-sm text-[#747963] dark:text-[#8B97B5]">Ref: #{escrow.id.slice(0, 9).toUpperCase()}</span>
            </div>
            <h1 className="break-words font-headline text-3xl font-extrabold leading-tight tracking-tighter sm:text-4xl md:text-5xl lg:text-6xl">
              {escrow.title}: <span className="text-[#007431]">{escrow.category.replace(/_/g, " ")}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PrintInvoiceButton
              escrowId={escrow.id}
              className="w-full rounded-full border border-[#C4C9AF] px-6 py-3 text-sm font-bold text-[#191C18] transition-colors hover:bg-[#F2F4ED] dark:border-[#2A3550]/50 dark:bg-[#0B1227] dark:text-[#EFF2EB] sm:w-auto sm:py-4"
            />
            <EscrowActions
              escrowId={escrow.id}
              status={escrow.status}
              isBuyer={isBuyer}
              isSeller={isSeller}
              paymentUrl={escrow.paymentUrl || undefined}
              mode="inline"
              allowedActions={headerActions}
            />
          </div>
        </header>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-8">
            <section className="rounded-[32px] bg-white p-5 shadow-sm dark:bg-[#111A42] sm:p-8">
              <h3 className="font-headline text-xl font-bold sm:text-2xl md:text-3xl">Transaction Progress</h3>
              <div className="mt-8 overflow-x-auto pb-2">
                <div className="relative flex min-w-[520px] justify-between">
                  <div className="absolute left-0 top-5 h-[2px] w-full bg-[#E7E9E2] dark:bg-[#171F3D]" />
                  <div className="absolute left-0 top-5 h-[2px] bg-[#007431]" style={{ width: `${progressPercent}%` }} />
                  {progressSteps.map((step, index) => {
                    const Icon = step.icon;
                    const done = index < progressIndex;
                    const active = index === progressIndex;
                    return (
                      <div key={step.label} className="relative z-10 flex flex-col items-center gap-3 bg-white px-2 dark:bg-[#111A42]">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-full ${
                            done
                              ? "bg-[#007431] text-white"
                              : active
                                ? "bg-[#C8F542] text-[#566E00] ring-4 ring-[#C8F542]/20"
                                : "bg-[#E7E9E2] text-[#747963] dark:bg-[#171F3D] dark:text-[#8B97B5]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <span
                          className={`font-label text-[10px] font-bold uppercase tracking-[0.12em] ${
                            done ? "text-[#007431]" : active ? "text-[#191C18] dark:text-[#EFF2EB]" : "text-[#747963] dark:text-[#8B97B5]/70"
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
              <EscrowNotes escrowId={escrow.id} currentUserId={userId} notes={escrow.notes} />

              <section className="flex flex-col justify-between rounded-[32px] bg-[#85FB9A]/25 p-5 sm:p-8">
                <div>
                  <h3 className="font-headline text-xl font-bold text-[#006E2D] sm:text-2xl md:text-3xl">Escrow Security</h3>
                  <p className="mt-4 text-sm leading-relaxed text-[#005320]/80">
                    Funds are held in a triple-locked cold vault. Release requires dual-factor
                    confirmation from the buyer or arbitration resolution.
                  </p>
                </div>
                <div className="mt-6 flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#007431] text-white">
                    <Shield className="h-5 w-5" />
                  </div>
                  <div className="font-mono text-xs font-bold tracking-[0.08em] text-[#007431]">
                    SURE-PROTECT ACTIVE
                  </div>
                </div>
              </section>
            </div>

            {latestDispute && latestDisputeThread ? (
              <section id="dispute-thread">
                <DisputeThreadClient
                  disputeId={latestDispute.id}
                  currentUserId={userId}
                  viewerIsAdmin={isAdmin}
                  initialThread={latestDisputeThread}
                />
              </section>
            ) : null}

            <section className="rounded-[32px] border border-dashed border-[#C4C9AF] bg-[#FFF8F8] p-5 dark:border-[#2A3550] sm:p-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                  <h3 className="flex items-center gap-2 font-headline text-xl font-bold sm:text-2xl md:text-3xl">
                    <Gavel className="h-5 w-5 text-[#BA1A1A]" />
                    Issue with the transaction?
                  </h3>
                  <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">
                    If the item does not match the description, you can open a dispute before the
                    inspection window closes.
                  </p>
                </div>
                {canOpenDispute ? (
                  <EscrowActions
                    escrowId={escrow.id}
                    status={escrow.status}
                    isBuyer={isBuyer}
                    isSeller={isSeller}
                    paymentUrl={escrow.paymentUrl || undefined}
                    mode="inline"
                    allowedActions={disputeActions}
                  />
                ) : (
                  <span className="rounded-full border border-[#C4C9AF] dark:border-[#2A3550] px-6 py-3 text-sm font-semibold text-[#747963] dark:text-[#8B97B5]">
                    Dispute unavailable for current status
                  </span>
                )}
              </div>
            </section>
          </div>

          <aside className="space-y-8 lg:col-span-4">
            <section className="rounded-[40px] bg-[#161F00] p-5 text-[#EFF2EB] shadow-2xl sm:p-8">
              <h3 className="font-label text-xs font-bold uppercase tracking-[0.25em] text-[#EFF2EB]/60">
                Financial Summary
              </h3>
              <div className="mt-8 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#EFF2EB]/70">Escrow Principal</span>
                  <span className="font-mono text-2xl font-bold sm:text-3xl md:text-xl">
                    {formatCurrency(escrow.amount, escrow.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#EFF2EB]/70">
                    Platform Fee ({escrow.feePayer === "BUYER" ? "Buyer pays" : "Seller pays"})
                  </span>
                  <span className="font-mono text-sm">{formatCurrency(escrow.fee, escrow.currency)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#EFF2EB]/70">Buyer Total Payment</span>
                  <span className="font-mono text-sm">{formatCurrency(buyerTotalPayment, escrow.currency)}</span>
                </div>
                <div className="flex items-end justify-between border-t border-[#EFF2EB]/20 pt-4">
                  <span className="text-lg font-bold sm:text-2xl md:text-3xl">Seller Payout</span>
                  <div className="text-right">
                    <div className="font-mono text-3xl font-black text-[#C8F542] sm:text-4xl md:text-5xl">
                      {formatCurrency(sellerPayout, escrow.currency)}
                    </div>
                    <div className="font-label text-[10px] uppercase tracking-[0.16em] text-[#EFF2EB]/50">
                      {escrow.currency} / Swift Equivalent
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <EscrowActions
                  escrowId={escrow.id}
                  status={escrow.status}
                  isBuyer={isBuyer}
                  isSeller={isSeller}
                  paymentUrl={escrow.paymentUrl || undefined}
                  mode="inline"
                  allowedActions={payoutActions}
                  fullWidth
                />
              </div>
            </section>

            <section className="rounded-[32px] bg-white p-5 shadow-sm dark:bg-[#111A42] sm:p-8">
              <h3 className="font-label text-xs font-bold uppercase tracking-[0.25em] text-[#747963] dark:text-[#8B97B5]">
                Counterparty
              </h3>
              <div className="mt-6 flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] text-xl font-bold text-[#444935] dark:text-[#9EA8CC]">
                  {counterparty.name?.[0]?.toUpperCase() || "U"}
                </div>
                <div>
                  <div className="break-words text-xl font-bold sm:text-2xl md:text-3xl">{counterparty.name || counterparty.email}</div>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#007431]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified Merchant
                  </div>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-4">
                <div className="rounded-[20px] bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                  <div className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Rating
                  </div>
                  <div className="mt-1 text-lg font-bold sm:text-2xl md:text-3xl">4.9/5.0</div>
                </div>
                <div className="rounded-[20px] bg-[#F2F4ED] dark:bg-[#0B1227] p-4">
                  <div className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Completed
                  </div>
                  <div className="mt-1 text-lg font-bold sm:text-2xl md:text-3xl">{sellerCompletedCount}</div>
                </div>
              </div>

              <Link
                href={
                  latestDispute
                    ? `/dashboard/escrows/${escrow.id}#dispute-thread`
                    : canOpenDispute
                      ? `/dashboard/escrows/${escrow.id}/dispute`
                      : `/dashboard/disputes`
                }
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550] py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                <MessageSquareIcon />
                {latestDispute ? "Open Dispute Thread" : "Secure Message"}
              </Link>
            </section>

            <section className="rounded-[32px] bg-white p-5 shadow-sm dark:bg-[#111A42] sm:p-8">
              <h3 className="font-label text-xs font-bold uppercase tracking-[0.25em] text-[#747963] dark:text-[#8B97B5]">
                Evidence Vault
              </h3>

              <div className="mt-6 space-y-3">
                {evidenceFiles.length === 0 ? (
                  <p className="text-sm text-[#747963] dark:text-[#8B97B5]">No evidence uploaded yet.</p>
                ) : (
                  evidenceFiles.slice(0, 6).map((file) => (
                    <a
                      key={file.id}
                      href={file.href}
                      className="flex items-center justify-between rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F8FAF3] dark:bg-[#050813] p-3 transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {file.fileType.startsWith("image/") ? (
                          <FileText className="h-4 w-4 text-[#006C52]" />
                        ) : (
                          <FileText className="h-4 w-4 text-[#006C52]" />
                        )}
                        <span className="max-w-[160px] truncate text-xs font-medium text-[#191C18] dark:text-[#EFF2EB] sm:max-w-[230px]">{file.fileName}</span>
                        <span className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[#747963] dark:text-[#8B97B5]">
                          {file.badge}
                        </span>
                      </div>
                      <Download className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                    </a>
                  ))
                )}
              </div>

              {(isBuyer || isSeller) ? (
                <StageEvidenceUploader escrowId={escrow.id} />
              ) : null}

              {escrow.disputes
                .filter((dispute) =>
                  ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"].includes(dispute.status)
                )
                .map((dispute) => (
                  <EvidenceUploader key={dispute.id} disputeId={dispute.id} />
                ))}
            </section>

            <section className="rounded-[24px] bg-white p-5 shadow-sm dark:bg-[#111A42] sm:p-6">
              <h3 className="font-headline text-lg font-bold">Recent Activity</h3>
              <div className="mt-4 space-y-3">
                {escrow.transactions.length === 0 ? (
                  <p className="text-sm text-[#747963] dark:text-[#8B97B5]">No transactions recorded yet.</p>
                ) : (
                  escrow.transactions.slice(0, 4).map((transaction) => (
                    <div
                      key={transaction.id}
                      className="flex items-center justify-between rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3"
                    >
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#444935] dark:text-[#9EA8CC]">
                          {transaction.type}
                        </p>
                        <p className="text-xs text-[#747963] dark:text-[#8B97B5]">{formatDateLabel(transaction.createdAt)}</p>
                      </div>
                      <p className="font-mono text-sm font-bold">
                        {formatCurrency(transaction.amount, transaction.currency)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </aside>
        </div>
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
          className="-mt-10 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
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
      <div className="h-24 md:hidden" />
    </div>
  );
}

function MessageSquareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden>
      <path d="M4 4.75A2.75 2.75 0 0 1 6.75 2h10.5A2.75 2.75 0 0 1 20 4.75v8.5A2.75 2.75 0 0 1 17.25 16H9.78l-3.95 3.16A1 1 0 0 1 4 18.38V16.4a2.75 2.75 0 0 1 0-5.45z" />
    </svg>
  );
}


