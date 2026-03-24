"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
    Loader2,
    CheckCircle2,
    Truck,
    XCircle,
    AlertTriangle,
    ExternalLink,
    CreditCard,
    RotateCcw,
} from "lucide-react";

interface EscrowActionsProps {
    escrowId: string;
    status: string;
    isBuyer: boolean;
    paymentUrl?: string;
}

export function EscrowActions({ escrowId, status, isBuyer, paymentUrl }: EscrowActionsProps) {
    const router = useRouter();
    const [loading, setLoading] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    const handleAction = async (action: string) => {
        setLoading(action);
        setError("");
        setInfo("");
        try {
            const res = await fetch(`/api/escrows/${escrowId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action }),
            });
            const data = await res.json();
            if (!res.ok) { setError(data.error); setLoading(null); return; }
            router.refresh();
        } catch {
            setError("Something went wrong");
        }
        setLoading(null);
    };

    const handleFund = async () => {
        setLoading("fund");
        setError("");
        setInfo("");
        try {
            const res = await fetch(`/api/escrows/${escrowId}/fund`, { method: "POST" });
            const data = await res.json();
            if (!res.ok) { setError(data.error); setLoading(null); return; }
            if (data.paymentUrl) window.location.href = data.paymentUrl;
        } catch {
            setError("Failed to initialize payment");
        }
        setLoading(null);
    };

    const handleSettle = async () => {
        setLoading("settle");
        setError("");
        setInfo("");
        try {
            const res = await fetch(`/api/escrows/${escrowId}/settle`, { method: "POST" });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "Failed to initiate payout");
                setLoading(null);
                return;
            }
            setInfo(data.message || "Payout request processed");
            router.refresh();
        } catch {
            setError("Failed to initiate payout");
        }
        setLoading(null);
    };

    const handleRefund = async () => {
        setLoading("refund");
        setError("");
        setInfo("");
        try {
            const res = await fetch(`/api/escrows/${escrowId}/refund`, { method: "POST" });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "Failed to initiate refund");
                setLoading(null);
                return;
            }
            setInfo(data.message || "Refund request processed");
            router.refresh();
        } catch {
            setError("Failed to initiate refund");
        }
        setLoading(null);
    };

    // Determine which actions to show
    const actions = [];

    if (status === "AWAITING_PAYMENT" && isBuyer) {
        if (paymentUrl) {
            actions.push(
                <a key="pay-link" href={paymentUrl} target="_blank" rel="noopener noreferrer" className="btn-primary justify-center flex-1">
                    <CreditCard className="w-4 h-4" /> Pay Now <ExternalLink className="w-4 h-4" />
                </a>
            );
        } else {
            actions.push(
                <button key="fund" onClick={handleFund} disabled={loading === "fund"} className="btn-primary justify-center flex-1">
                    {loading === "fund" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CreditCard className="w-4 h-4" /> Initialize Payment</>}
                </button>
            );
        }
    }

    if (status === "FUNDED" && !isBuyer) {
        actions.push(
            <button key="deliver" onClick={() => handleAction("mark_delivered")} disabled={!!loading} className="btn-primary justify-center flex-1">
                {loading === "mark_delivered" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Truck className="w-4 h-4" /> Mark as Delivered</>}
            </button>
        );
    }

    if (status === "DELIVERED" && isBuyer) {
        actions.push(
            <button key="confirm" onClick={() => handleAction("confirm_delivery")} disabled={!!loading} className="btn-primary justify-center flex-1">
                {loading === "confirm_delivery" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle2 className="w-4 h-4" /> Confirm Delivery</>}
            </button>
        );
    }

    if (["FUNDED", "DELIVERED"].includes(status)) {
        actions.push(
            <button key="dispute" onClick={() => router.push(`/dashboard/escrows/${escrowId}/dispute`)} className="btn-secondary justify-center text-sd-warning border-sd-warning/30 hover:bg-sd-warning/10">
                <AlertTriangle className="w-4 h-4" /> Open Dispute
            </button>
        );
    }

    if (["CREATED", "AWAITING_PAYMENT"].includes(status)) {
        actions.push(
            <button key="cancel" onClick={() => handleAction("cancel")} disabled={!!loading} className="btn-secondary justify-center text-sd-danger border-sd-danger/30 hover:bg-sd-danger/10">
                {loading === "cancel" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><XCircle className="w-4 h-4" /> Cancel</>}
            </button>
        );
    }

    if (["COMPLETED", "RESOLVED_RELEASE"].includes(status) && isBuyer) {
        actions.push(
            <button key="settle" onClick={handleSettle} disabled={!!loading} className="btn-secondary justify-center border-sd-primary/30 hover:bg-sd-primary/10">
                {loading === "settle" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CreditCard className="w-4 h-4" /> Trigger Payout</>}
            </button>
        );
    }

    if (status === "RESOLVED_REFUND" && isBuyer) {
        actions.push(
            <button
                key="refund"
                onClick={handleRefund}
                disabled={!!loading}
                className="btn-secondary justify-center text-sd-warning border-sd-warning/30 hover:bg-sd-warning/10"
            >
                {loading === "refund" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                    <>
                        <RotateCcw className="w-4 h-4" /> Trigger Refund
                    </>
                )}
            </button>
        );
    }

    if (actions.length === 0) return null;

    return (
        <div className="glass-card p-6">
            <h2 className="text-lg font-semibold mb-4">Actions</h2>
            {error && <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm mb-4">{error}</div>}
            {info && <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm mb-4">{info}</div>}
            <div className="flex flex-col sm:flex-row gap-3">{actions}</div>
        </div>
    );
}
