import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3 } from "lucide-react";
import { auth } from "@/lib/auth";
import { verifyEscrowFundingByReference } from "@/lib/payment-verification";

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
  if (!session?.user?.id) redirect("/auth/login");

  const params = await searchParams;
  const reference = params.reference || params.trxref || "";
  const escrowIdFromQuery = params.escrowId;

  let mode: "success" | "pending" | "error" = "pending";
  let title = "Payment status pending";
  let message = "We could not confirm this payment yet.";
  let escrowId: string | undefined = escrowIdFromQuery;

  if (!reference) {
    mode = "error";
    title = "Missing payment reference";
    message = "Payment reference is required to verify your funding status.";
  } else {
    try {
      const result = await verifyEscrowFundingByReference(reference, {
        actorUserId: session.user.id,
        expectedEscrowId: escrowIdFromQuery,
      });
      escrowId = result.escrowId || escrowIdFromQuery;

      if (result.verified) {
        mode = "success";
        title = "Payment confirmed";
        message = "Your escrow funding has been confirmed successfully.";
      } else {
        mode = "pending";
        title = "Payment not confirmed yet";
        message = `Provider status is "${result.providerStatus}". If you completed payment recently, refresh in a few moments.`;
      }
    } catch (error) {
      mode = "error";
      title = "Verification failed";
      message =
        error instanceof Error
          ? error.message
          : "Unable to verify payment at this time.";
    }
  }

  const Icon =
    mode === "success"
      ? CheckCircle2
      : mode === "pending"
        ? Clock3
        : AlertTriangle;
  const accent =
    mode === "success"
      ? "text-sd-success"
      : mode === "pending"
        ? "text-sd-warning"
        : "text-sd-danger";

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-2xl mx-auto">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="glass-card p-8">
          <div className="flex items-center gap-3 mb-4">
            <Icon className={`w-6 h-6 ${accent}`} />
            <h1 className="text-2xl font-bold">{title}</h1>
          </div>

          <p className="text-sd-text-muted text-sm">{message}</p>

          {reference && (
            <p className="text-xs text-sd-text-muted mt-3 break-all">
              Reference: {reference}
            </p>
          )}

          <div className="flex flex-wrap gap-2 mt-6">
            {escrowId ? (
              <Link href={`/dashboard/escrows/${escrowId}`} className="btn-primary text-sm">
                View Escrow
              </Link>
            ) : (
              <Link href="/dashboard/escrows" className="btn-primary text-sm">
                View My Escrows
              </Link>
            )}
            <Link href="/dashboard/transactions" className="btn-secondary text-sm">
              View Transactions
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
