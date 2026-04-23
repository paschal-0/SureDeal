import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merge Tailwind CSS classes with clsx.
 */
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

/**
 * Format amount from kobo to naira display string.
 * e.g. 10000000 (kobo) -> "₦100,000.00"
 */
export function formatCurrency(amountInKobo: number | bigint, currency = "NGN"): string {
    const amount = Number(amountInKobo) / 100;
    return new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency,
        minimumFractionDigits: 2,
    }).format(amount);
}

/**
 * Convert naira amount to kobo.
 */
export function toKobo(naira: number): bigint {
    return BigInt(Math.round(naira * 100));
}

/**
 * Convert kobo to naira.
 */
export function toNaira(kobo: number | bigint): number {
    return Number(kobo) / 100;
}

/**
 * Calculate escrow fee based on tiered structure.
 * ₦0–50,000: 2.5% (min ₦250)
 * ₦50,001–500,000: 2.0%
 * ₦500,001+: 1.5%
 */
export function calculateFee(amountInKobo: bigint): bigint {
    const amountNaira = Number(amountInKobo) / 100;
    let feeNaira: number;

    if (amountNaira <= 50000) {
        feeNaira = Math.max(amountNaira * 0.025, 250);
    } else if (amountNaira <= 500000) {
        feeNaira = amountNaira * 0.02;
    } else {
        feeNaira = amountNaira * 0.015;
    }

    return BigInt(Math.round(feeNaira * 100));
}

/**
 * Generate a unique reference string.
 */
export function generateReference(prefix = "SD"): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${prefix}-${timestamp}-${random}`;
}

/**
 * Truncate text with ellipsis.
 */
export function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + "...";
}

/**
 * Get initials from a name.
 */
export function getInitials(name: string): string {
    return name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .substring(0, 2);
}

/**
 * Status badge color mapping.
 */
export function getStatusColor(status: string): string {
    const colors: Record<string, string> = {
        CREATED: "bg-gray-100 text-gray-700",
        AWAITING_PAYMENT: "bg-yellow-100 text-yellow-700",
        FUNDED: "bg-blue-100 text-blue-700",
        DELIVERED: "bg-indigo-100 text-indigo-700",
        COMPLETED: "bg-green-100 text-green-700",
        DISPUTED: "bg-red-100 text-red-700",
        RESOLVED_RELEASE: "bg-green-100 text-green-700",
        RESOLVED_REFUND: "bg-orange-100 text-orange-700",
        SETTLED: "bg-emerald-100 text-emerald-700",
        REFUNDED: "bg-orange-100 text-orange-700",
        EXPIRED: "bg-gray-100 text-gray-500",
        CANCELLED: "bg-gray-100 text-gray-500",
    };
    return colors[status] || "bg-gray-100 text-gray-700";
}

/**
 * Human-readable status label.
 */
export function getStatusLabel(status: string): string {
    const labels: Record<string, string> = {
        CREATED: "Created",
        AWAITING_PAYMENT: "Awaiting Payment",
        FUNDED: "Funded",
        DELIVERED: "Delivered",
        COMPLETED: "Completed",
        DISPUTED: "Disputed",
        RESOLVED_RELEASE: "Released (Dispute)",
        RESOLVED_REFUND: "Refunded (Dispute)",
        SETTLED: "Settled",
        REFUNDED: "Refunded",
        EXPIRED: "Expired",
        CANCELLED: "Cancelled",
    };
    return labels[status] || status;
}
