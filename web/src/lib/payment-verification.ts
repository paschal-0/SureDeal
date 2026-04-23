import { markEscrowFunded } from "./escrow-engine";
import { db } from "./db";
import { verifyPayment } from "./payments";

export interface EscrowFundingVerificationResult {
  reference: string;
  providerStatus: string;
  verified: boolean;
  applied: boolean;
  escrowId?: string;
  amount: number;
  currency: string;
  channel: string;
  customerEmail: string;
}

interface EscrowFundingVerificationOptions {
  actorUserId?: string;
  expectedEscrowId?: string;
}

function extractEscrowId(metadata: Record<string, unknown> | undefined) {
  if (!metadata || typeof metadata !== "object") return undefined;

  const escrowId = metadata.escrow_id ?? metadata.escrowId;
  return typeof escrowId === "string" ? escrowId : undefined;
}

/**
 * Verify funding with provider and apply escrow funding transition when confirmed.
 */
export async function verifyEscrowFundingByReference(
  reference: string,
  options?: EscrowFundingVerificationOptions
): Promise<EscrowFundingVerificationResult> {
  const verified = await verifyPayment(reference);
  const escrowIdFromMetadata = extractEscrowId(verified.metadata);
  const escrowByReference = await db.escrow.findUnique({
    where: { paymentReference: verified.reference },
    select: {
      id: true,
      buyerId: true,
      buyer: { select: { email: true } },
    },
  });

  if (!escrowByReference) {
    throw new Error("Escrow not found for payment reference.");
  }

  if (
    options?.expectedEscrowId &&
    options.expectedEscrowId !== escrowByReference.id
  ) {
    throw new Error("Payment reference does not match escrow context.");
  }

  if (options?.actorUserId && options.actorUserId !== escrowByReference.buyerId) {
    throw new Error("You are not authorized to verify this payment.");
  }

  const providerEmail = verified.customerEmail.toLowerCase();
  const buyerEmail = escrowByReference.buyer.email.toLowerCase();
  if (providerEmail !== buyerEmail) {
    throw new Error("Payment customer does not match escrow buyer.");
  }

  if (!verified.verified) {
    return {
      reference: verified.reference,
      providerStatus: verified.status,
      verified: false,
      applied: false,
      escrowId: escrowByReference.id || escrowIdFromMetadata,
      amount: verified.amount,
      currency: verified.currency,
      channel: verified.channel,
      customerEmail: verified.customerEmail,
    };
  }

  const escrow = await markEscrowFunded(verified.reference, verified.reference, {
    paidAmountKobo: BigInt(verified.amount),
  });

  return {
    reference: verified.reference,
    providerStatus: verified.status,
    verified: true,
    applied: true,
    escrowId: escrow.id || escrowByReference.id || escrowIdFromMetadata,
    amount: verified.amount,
    currency: verified.currency,
    channel: verified.channel,
    customerEmail: verified.customerEmail,
  };
}
