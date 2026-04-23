"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  RotateCcw,
  Truck,
  XCircle,
} from "lucide-react";

export type EscrowActionKey =
  | "pay"
  | "fund"
  | "deliver"
  | "confirm"
  | "dispute"
  | "cancel"
  | "settle"
  | "refund";

interface EscrowActionsProps {
  escrowId: string;
  status: string;
  isBuyer: boolean;
  isSeller: boolean;
  paymentUrl?: string;
  mode?: "panel" | "inline";
  allowedActions?: EscrowActionKey[];
  fullWidth?: boolean;
}

interface ActionDescriptor {
  key: EscrowActionKey;
  label: string;
  kind: "primary" | "secondary" | "danger";
  onClick?: () => void;
  href?: string;
  icon: ReactNode;
}

export function EscrowActions({
  escrowId,
  status,
  isBuyer,
  isSeller,
  paymentUrl,
  mode = "panel",
  allowedActions,
  fullWidth = false,
}: EscrowActionsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<EscrowActionKey | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const handleAction = async (action: string) => {
    setLoading(action as EscrowActionKey);
    setError("");
    setInfo("");
    try {
      const res = await fetch(`/api/escrows/${escrowId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed");
        setLoading(null);
        return;
      }
      router.refresh();
    } catch {
      setError("Something went wrong.");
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
      if (!res.ok) {
        setError(data.error || "Failed to initialize payment.");
        setLoading(null);
        return;
      }
      if (data.paymentUrl) {
        window.location.assign(data.paymentUrl);
      }
    } catch {
      setError("Failed to initialize payment.");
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
        setError(data.error || "Failed to initiate payout.");
        setLoading(null);
        return;
      }
      setInfo(data.message || "Payout request processed.");
      router.refresh();
    } catch {
      setError("Failed to initiate payout.");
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
        setError(data.error || "Failed to initiate refund.");
        setLoading(null);
        return;
      }
      setInfo(data.message || "Refund request processed.");
      router.refresh();
    } catch {
      setError("Failed to initiate refund.");
    }
    setLoading(null);
  };

  const actionDescriptors: ActionDescriptor[] = [];

  if (status === "AWAITING_PAYMENT" && isBuyer) {
    if (paymentUrl) {
      actionDescriptors.push({
        key: "pay",
        label: "Pay Now",
        kind: "primary",
        href: paymentUrl,
        icon: <ExternalLink className="h-4 w-4" />,
      });
    } else {
      actionDescriptors.push({
        key: "fund",
        label: "Fund Escrow",
        kind: "primary",
        onClick: handleFund,
        icon: <CreditCard className="h-4 w-4" />,
      });
    }
  }

  if (status === "FUNDED" && isSeller) {
    actionDescriptors.push({
      key: "deliver",
      label: "Mark as Delivered",
      kind: "primary",
      onClick: () => handleAction("mark_delivered"),
      icon: <Truck className="h-4 w-4" />,
    });
  }

  if (status === "DELIVERED" && isBuyer) {
    actionDescriptors.push({
      key: "confirm",
      label: "Confirm & Release Delivery",
      kind: "primary",
      onClick: () => handleAction("confirm_delivery"),
      icon: <CheckCircle2 className="h-4 w-4" />,
    });
  }

  if ((isBuyer || isSeller) && ["FUNDED", "DELIVERED"].includes(status)) {
    actionDescriptors.push({
      key: "dispute",
      label: "Open Dispute",
      kind: "danger",
      onClick: () => router.push(`/dashboard/escrows/${escrowId}/dispute`),
      icon: <AlertTriangle className="h-4 w-4" />,
    });
  }

  if ((isBuyer || isSeller) && ["CREATED", "AWAITING_PAYMENT"].includes(status)) {
    actionDescriptors.push({
      key: "cancel",
      label: "Cancel",
      kind: "secondary",
      onClick: () => handleAction("cancel"),
      icon: <XCircle className="h-4 w-4" />,
    });
  }

  if (["COMPLETED", "RESOLVED_RELEASE"].includes(status) && isBuyer) {
    actionDescriptors.push({
      key: "settle",
      label: "Trigger Payout",
      kind: "secondary",
      onClick: handleSettle,
      icon: <CreditCard className="h-4 w-4" />,
    });
  }

  if (status === "RESOLVED_REFUND" && isBuyer) {
    actionDescriptors.push({
      key: "refund",
      label: "Trigger Refund",
      kind: "secondary",
      onClick: handleRefund,
      icon: <RotateCcw className="h-4 w-4" />,
    });
  }

  const actions = allowedActions
    ? actionDescriptors.filter((action) => allowedActions.includes(action.key))
    : actionDescriptors;

  if (actions.length === 0 && !error && !info) return null;

  const buttonBase = fullWidth
    ? "inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-4 text-sm font-bold transition-all active:scale-95"
    : "inline-flex items-center justify-center gap-2 rounded-full px-6 py-4 text-sm font-bold transition-all active:scale-95";

  const buttonClassForKind = (kind: ActionDescriptor["kind"]) => {
    if (kind === "primary")
      return "bg-[#C8F542] text-[#566E00] shadow-lg shadow-[#C8F542]/20 hover:brightness-95";
    if (kind === "danger")
      return "border-2 border-[#BA1A1A] bg-transparent text-[#BA1A1A] hover:bg-[#BA1A1A]/5";
    return "border border-[#C4C9AF] dark:border-[#2A3550] bg-white dark:bg-[#111A42] text-[#191C18] dark:text-[#EFF2EB] hover:bg-[#F2F4ED] dark:bg-[#0B1227]";
  };

  const content = (
    <>
      {error ? (
        <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-3 text-xs text-[#93000A]">
          {error}
        </div>
      ) : null}
      {info ? (
        <div className="rounded-xl border border-[#007431]/20 bg-[#85FB9A]/20 p-3 text-xs text-[#007431]">
          {info}
        </div>
      ) : null}
      {actions.length > 0 ? (
        <div className={`flex flex-wrap gap-3 ${fullWidth ? "w-full" : ""}`}>
          {actions.map((action) => {
            const isLoading = loading === action.key;
            const className = `${buttonBase} ${buttonClassForKind(action.kind)}`;

            if (action.href) {
              return (
                <a
                  key={action.key}
                  href={action.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={className}
                >
                  {action.icon}
                  {action.label}
                </a>
              );
            }

            return (
              <button
                key={action.key}
                type="button"
                onClick={action.onClick}
                disabled={Boolean(loading)}
                className={`${className} disabled:cursor-not-allowed disabled:opacity-70`}
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : action.icon}
                {action.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </>
  );

  if (mode === "inline") {
    return <div className="space-y-3">{content}</div>;
  }

  return (
    <div className="rounded-[24px] bg-white dark:bg-[#111A42] p-6 shadow-sm">
      <h3 className="mb-4 font-headline text-lg font-bold">Actions</h3>
      <div className="space-y-3">{content}</div>
    </div>
  );
}

