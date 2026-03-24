import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency, getStatusColor, getStatusLabel } from "@/lib/utils";
import { ArrowLeft, Clock, CheckCircle2, AlertTriangle, Banknote, User, Calendar, Shield } from "lucide-react";
import { EscrowActions } from "./actions-client";
import { EvidenceUploader } from "./evidence-uploader";

export default async function EscrowDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.id) redirect("/auth/login");
    const { id } = await params;
    const userId = session.user.id;

    const escrow = await db.escrow.findUnique({
        where: { id },
        include: {
            buyer: { select: { id: true, name: true, email: true } },
            seller: { select: { id: true, name: true, email: true } },
            statusHistory: { orderBy: { createdAt: "desc" }, include: { changedBy: { select: { name: true } } } },
            disputes: {
                include: {
                    openedBy: { select: { name: true } },
                    evidence: {
                        include: { uploadedBy: { select: { name: true, email: true } } },
                        orderBy: { createdAt: "desc" },
                    },
                },
            },
        },
    });

    if (!escrow) redirect("/dashboard");
    if (escrow.buyerId !== userId && escrow.sellerId !== userId) redirect("/dashboard");
    const isBuyer = escrow.buyerId === userId;

    return (
        <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
            <div className="max-w-4xl mx-auto">
                <Link href="/dashboard" className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6">
                    <ArrowLeft className="w-4 h-4" /> Back to Dashboard
                </Link>

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <h1 className="text-2xl font-bold">{escrow.title}</h1>
                            <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(escrow.status)}`}>
                                {getStatusLabel(escrow.status)}
                            </span>
                        </div>
                        <p className="text-sd-text-muted text-sm">ID: {escrow.id}</p>
                    </div>
                    <span className="text-2xl font-bold gradient-text">{formatCurrency(escrow.amount)}</span>
                </div>

                <div className="grid lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 space-y-6">
                        <div className="glass-card p-6">
                            <h2 className="text-lg font-semibold mb-4">Deal Information</h2>
                            {escrow.description && <p className="text-sd-text-muted text-sm mb-4">{escrow.description}</p>}
                            <div className="grid sm:grid-cols-2 gap-4">
                                {[
                                    { icon: <User className="w-4 h-4" />, label: "Buyer", value: `${escrow.buyer.name || escrow.buyer.email}${isBuyer ? " (You)" : ""}` },
                                    { icon: <User className="w-4 h-4" />, label: "Seller", value: `${escrow.seller.name || escrow.seller.email}${!isBuyer ? " (You)" : ""}` },
                                    { icon: <Banknote className="w-4 h-4" />, label: "Fee", value: formatCurrency(escrow.fee) },
                                    { icon: <Shield className="w-4 h-4" />, label: "Inspection", value: `${escrow.inspectionPeriod} days` },
                                    { icon: <Calendar className="w-4 h-4" />, label: "Created", value: new Date(escrow.createdAt).toLocaleDateString("en-NG") },
                                ].map((item, i) => (
                                    <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-sd-bg-dark/50">
                                        <div className="text-sd-text-muted mt-0.5">{item.icon}</div>
                                        <div><p className="text-xs text-sd-text-muted">{item.label}</p><p className="text-sm font-medium">{item.value}</p></div>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <EscrowActions escrowId={escrow.id} status={escrow.status} isBuyer={isBuyer} paymentUrl={escrow.paymentUrl || undefined} />
                        {escrow.disputes.length > 0 && (
                            <div className="glass-card p-6">
                                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-sd-warning" />Disputes</h2>
                                {escrow.disputes.map((d) => (
                                    <div key={d.id} className="p-4 rounded-lg border border-sd-border bg-sd-bg-dark/50 mb-3">
                                        <div className="flex justify-between mb-2"><span className="text-sm font-medium">{d.reason.replace(/_/g, " ")}</span><span className="text-xs text-sd-text-muted">by {d.openedBy.name}</span></div>
                                        <p className="text-sm text-sd-text-muted">{d.description}</p>
                                        {d.evidence.length > 0 && (
                                            <div className="mt-3 space-y-2">
                                                <p className="text-xs text-sd-text-muted">Evidence Files</p>
                                                {d.evidence.map((e) => (
                                                    <a
                                                        key={e.id}
                                                        href={`/api/disputes/${d.id}/evidence/${e.id}/download`}
                                                        className="block text-xs text-sd-primary-light hover:underline"
                                                    >
                                                        {e.fileName} ({e.fileType}) - {e.uploadedBy.name || e.uploadedBy.email}
                                                    </a>
                                                ))}
                                            </div>
                                        )}
                                        {["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"].includes(d.status) && (
                                            <EvidenceUploader disputeId={d.id} />
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="glass-card p-6 h-fit">
                        <h2 className="text-lg font-semibold mb-4">Timeline</h2>
                        {escrow.statusHistory.map((e, i) => (
                            <div key={e.id} className="flex gap-3">
                                <div className="flex flex-col items-center">
                                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs ${i === 0 ? "bg-sd-primary/20 text-sd-primary-light" : "bg-sd-border text-sd-text-muted"}`}>
                                        {i === 0 ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                                    </div>
                                    {i < escrow.statusHistory.length - 1 && <div className="w-px h-8 bg-sd-border" />}
                                </div>
                                <div className="pb-4">
                                    <p className="text-sm font-medium">{getStatusLabel(e.toStatus)}</p>
                                    <p className="text-xs text-sd-text-muted">{e.reason}</p>
                                    <p className="text-xs text-sd-text-muted">{new Date(e.createdAt).toLocaleString("en-NG")}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
