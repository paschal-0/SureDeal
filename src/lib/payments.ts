/**
 * SureDeal — Paystack Payment Adapter
 * 
 * Handles all interactions with the Paystack API:
 * - Initialize transactions (for escrow funding)
 * - Verify transactions
 * - Initiate transfers (payouts to sellers)
 * - Webhook signature verification
 */

import crypto from "crypto";
import { NIGERIAN_BANKS } from "./banks";

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY!;
const PAYSTACK_BASE_URL = "https://api.paystack.co";

// ============================================================
// TYPES
// ============================================================

interface PaystackInitResponse {
    status: boolean;
    message: string;
    data: {
        authorization_url: string;
        access_code: string;
        reference: string;
    };
}

interface PaystackVerifyResponse {
    status: boolean;
    message: string;
    data: {
        id: number;
        status: string;
        reference: string;
        amount: number;
        currency: string;
        channel: string;
        paid_at: string;
        customer: {
            email: string;
        };
        metadata: Record<string, unknown>;
    };
}

interface PaystackTransferRecipientResponse {
    status: boolean;
    message: string;
    data: {
        recipient_code: string;
        name: string;
        type: string;
    };
}

interface PaystackResolveAccountResponse {
    status: boolean;
    message: string;
    data: {
        account_number: string;
        account_name: string;
        bank_id: number;
    };
}

interface PaystackTransferResponse {
    status: boolean;
    message: string;
    data: {
        reference: string;
        status: string;
        transfer_code: string;
        amount: number;
    };
}

interface PaystackTransferVerifyResponse {
    status: boolean;
    message: string;
    data: {
        reference: string;
        status: string;
    };
}

interface PaystackRefundInitiateResponse {
    status: boolean;
    message: string;
    data: {
        reference: string;
        status: string;
    };
}

interface PaystackRefundVerifyResponse {
    status: boolean;
    message: string;
    data: {
        reference: string;
        status: string;
    };
}

export interface PaystackWebhookEvent {
    event: string;
    data: {
        id: number;
        reference: string;
        status: string;
        amount: number;
        currency: string;
        channel: string;
        paid_at: string;
        metadata: Record<string, unknown>;
        customer: {
            email: string;
        };
    };
}

// ============================================================
// API HELPERS
// ============================================================

async function paystackRequest<T>(
    endpoint: string,
    method: "GET" | "POST" = "GET",
    body?: Record<string, unknown>
): Promise<T> {
    const response = await fetch(`${PAYSTACK_BASE_URL}${endpoint}`, {
        method,
        headers: {
            Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
            "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Paystack API error: ${response.status} — ${error}`);
    }

    return response.json() as Promise<T>;
}

// ============================================================
// PAYMENT FUNCTIONS
// ============================================================

/**
 * Initialize a Paystack transaction for escrow funding.
 * Returns the authorization URL to redirect the buyer to.
 */
export async function initializePayment(params: {
    email: string;
    amount: number; // in kobo
    reference: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
}): Promise<{ authorizationUrl: string; accessCode: string; reference: string }> {
    const result = await paystackRequest<PaystackInitResponse>(
        "/transaction/initialize",
        "POST",
        {
            email: params.email,
            amount: params.amount,
            reference: params.reference,
            callback_url: params.callbackUrl || `${process.env.NEXT_PUBLIC_APP_URL}/escrow/payment/verify`,
            metadata: {
                ...params.metadata,
                custom_fields: [
                    {
                        display_name: "Platform",
                        variable_name: "platform",
                        value: "SureDeal Escrow",
                    },
                ],
            },
        }
    );

    return {
        authorizationUrl: result.data.authorization_url,
        accessCode: result.data.access_code,
        reference: result.data.reference,
    };
}

/**
 * Verify a Paystack transaction by reference.
 */
export async function verifyPayment(reference: string): Promise<{
    reference: string;
    status: string;
    verified: boolean;
    amount: number;
    currency: string;
    channel: string;
    paidAt: string;
    customerEmail: string;
    metadata: Record<string, unknown>;
}> {
    const result = await paystackRequest<PaystackVerifyResponse>(
        `/transaction/verify/${reference}`
    );

    return {
        reference: result.data.reference,
        status: result.data.status,
        verified: result.data.status === "success",
        amount: result.data.amount,
        currency: result.data.currency,
        channel: result.data.channel,
        paidAt: result.data.paid_at,
        customerEmail: result.data.customer.email,
        metadata: result.data.metadata || {},
    };
}

/**
 * Create a transfer recipient (seller's bank account).
 */
export async function createTransferRecipient(params: {
    name: string;
    accountNumber: string;
    bankCode: string;
}): Promise<string> {
    const result = await paystackRequest<PaystackTransferRecipientResponse>(
        "/transferrecipient",
        "POST",
        {
            type: "nuban",
            name: params.name,
            account_number: params.accountNumber,
            bank_code: params.bankCode,
            currency: "NGN",
        }
    );

    return result.data.recipient_code;
}

/**
 * Initiate a transfer (payout) to a seller.
 */
export async function initiateTransfer(params: {
    recipientCode: string;
    amount: number; // in kobo
    reference: string;
    reason?: string;
}): Promise<{ transferCode: string; reference: string; status: string }> {
    const result = await paystackRequest<PaystackTransferResponse>(
        "/transfer",
        "POST",
        {
            source: "balance",
            amount: params.amount,
            recipient: params.recipientCode,
            reference: params.reference,
            reason: params.reason || "SureDeal escrow payout",
        }
    );

    return {
        transferCode: result.data.transfer_code,
        reference: result.data.reference,
        status: result.data.status,
    };
}

/**
 * Resolve a Nigerian bank account number to the account holder name.
 */
export async function resolveBankAccount(params: {
    accountNumber: string;
    bankCode: string;
}): Promise<{ accountName: string }> {
    const query = new URLSearchParams({
        account_number: params.accountNumber,
        bank_code: params.bankCode,
    });

    const result = await paystackRequest<PaystackResolveAccountResponse>(
        `/bank/resolve?${query.toString()}`
    );

    return {
        accountName: result.data.account_name,
    };
}

/**
 * Verify a transfer by reference.
 */
export async function verifyTransfer(reference: string): Promise<{
    reference: string;
    status: string;
}> {
    const result = await paystackRequest<PaystackTransferVerifyResponse>(
        `/transfer/verify/${reference}`
    );

    return {
        reference: result.data.reference,
        status: result.data.status,
    };
}

/**
 * Initiate a refund for a completed payment.
 */
export async function initiateRefund(params: {
    transaction: string;
    amount?: number; // in kobo
    merchantNote?: string;
    customerNote?: string;
}): Promise<{
    reference: string;
    status: string;
}> {
    const result = await paystackRequest<PaystackRefundInitiateResponse>(
        "/refund",
        "POST",
        {
            transaction: params.transaction,
            amount: params.amount,
            merchant_note: params.merchantNote,
            customer_note: params.customerNote,
        }
    );

    return {
        reference: result.data.reference,
        status: result.data.status,
    };
}

/**
 * Verify a refund by reference.
 */
export async function verifyRefund(reference: string): Promise<{
    reference: string;
    status: string;
}> {
    const result = await paystackRequest<PaystackRefundVerifyResponse>(
        `/refund/${reference}`
    );

    return {
        reference: result.data.reference,
        status: result.data.status,
    };
}

// ============================================================
// WEBHOOK VERIFICATION
// ============================================================

/**
 * Verify Paystack webhook signature.
 */
export function verifyWebhookSignature(
    body: string,
    signature: string
): boolean {
    const hash = crypto
        .createHmac("sha512", PAYSTACK_SECRET_KEY)
        .update(body)
        .digest("hex");

    return hash === signature;
}
export { NIGERIAN_BANKS };
