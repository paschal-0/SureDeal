import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EscrowStatus } from "@prisma/client";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { DisputeForm } from "./form-client";

const DISPUTABLE_STATUSES: EscrowStatus[] = [
  EscrowStatus.FUNDED,
  EscrowStatus.DELIVERED,
];

export default async function DisputePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const { id } = await params;

  const escrow = await db.escrow.findUnique({
    where: { id },
    include: {
      buyer: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true, email: true } },
    },
  });

  if (!escrow) redirect("/dashboard");

  const isParticipant =
    escrow.buyerId === session.user.id || escrow.sellerId === session.user.id;
  if (!isParticipant) redirect("/dashboard");

  if (!DISPUTABLE_STATUSES.includes(escrow.status)) {
    redirect(`/dashboard/escrows/${id}`);
  }

  const counterparty =
    escrow.buyerId === session.user.id ? escrow.seller : escrow.buyer;

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-3xl mx-auto">
        <Link
          href={`/dashboard/escrows/${id}`}
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Escrow
        </Link>

        <div className="glass-card p-6 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-5 h-5 text-sd-warning" />
            <h1 className="text-xl font-bold">Dispute Escrow</h1>
          </div>
          <div className="space-y-1 text-sm">
            <p>
              <span className="text-sd-text-muted">Escrow:</span> {escrow.title}
            </p>
            <p>
              <span className="text-sd-text-muted">Counterparty:</span>{" "}
              {counterparty.name || counterparty.email}
            </p>
            <p>
              <span className="text-sd-text-muted">Current status:</span>{" "}
              {escrow.status.replaceAll("_", " ")}
            </p>
          </div>
        </div>

        <DisputeForm escrowId={id} />
      </div>
    </div>
  );
}
