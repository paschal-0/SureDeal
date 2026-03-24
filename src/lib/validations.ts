/**
 * SureDeal — Zod Validation Schemas
 * 
 * Shared validation schemas for forms and API routes.
 */

import { z } from "zod";

// ============================================================
// AUTH
// ============================================================

export const signUpSchema = z.object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    email: z.string().email("Invalid email address"),
    phone: z
        .string()
        .regex(/^(\+234|0)[789]\d{9}$/, "Invalid Nigerian phone number")
        .optional(),
    password: z
        .string()
        .min(8, "Password must be at least 8 characters")
        .regex(
            /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
            "Password must contain uppercase, lowercase, and a number"
        ),
});

export const signInSchema = z.object({
    email: z.string().email("Invalid email address"),
    password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
    email: z.string().email("Invalid email address"),
});

export const resetPasswordSchema = z
    .object({
        email: z.string().email("Invalid email address"),
        token: z.string().min(20, "Invalid token"),
        password: z
            .string()
            .min(8, "Password must be at least 8 characters")
            .regex(
                /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
                "Password must contain uppercase, lowercase, and a number"
            ),
        confirmPassword: z.string().min(1, "Confirm your password"),
    })
    .refine((data) => data.password === data.confirmPassword, {
        path: ["confirmPassword"],
        message: "Passwords do not match",
    });

// ============================================================
// ESCROW
// ============================================================

export const createEscrowSchema = z.object({
    title: z
        .string()
        .min(3, "Title must be at least 3 characters")
        .max(100, "Title must not exceed 100 characters"),
    description: z
        .string()
        .max(2000, "Description must not exceed 2000 characters")
        .optional(),
    amount: z
        .number()
        .min(500, "Minimum escrow amount is ₦500")
        .max(50000000, "Maximum escrow amount is ₦50,000,000"),
    currency: z.string().default("NGN"),
    category: z.enum([
        "PRODUCT",
        "SERVICE",
        "VEHICLE",
        "PROPERTY",
        "DIGITAL_GOODS",
        "OTHER",
    ]),
    sellerEmail: z.string().email("Invalid seller email address"),
    deliveryDeadline: z.string().datetime().optional(),
    inspectionPeriod: z.number().min(1).max(14).default(3),
});

// ============================================================
// DISPUTE
// ============================================================

export const createDisputeSchema = z.object({
    escrowId: z.string().min(1, "Escrow ID is required"),
    reason: z.enum([
        "NON_DELIVERY",
        "NOT_AS_DESCRIBED",
        "DAMAGED",
        "FRAUD",
        "CHARGEBACK",
        "OTHER",
    ]),
    description: z
        .string()
        .min(20, "Please provide more detail (at least 20 characters)")
        .max(5000),
});

export const resolveDisputeSchema = z.object({
    disputeId: z.string().min(1),
    decision: z.enum(["RESOLVED_BUYER", "RESOLVED_SELLER"]),
    notes: z.string().max(5000).optional(),
});

export const adminUpdateDisputeStatusSchema = z.object({
    disputeId: z.string().min(1),
    status: z.enum(["UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"]),
    notes: z.string().max(5000).optional(),
});

export const adminUpdateKycSchema = z.object({
    userId: z.string().min(1),
    kycStatus: z.enum(["NONE", "PENDING", "VERIFIED", "REJECTED"]),
    notes: z.string().max(1000).optional(),
});

// ============================================================
// USER PROFILE
// ============================================================

export const updateProfileSchema = z
    .object({
        name: z.string().min(2).max(100).optional(),
        phone: z
            .string()
            .regex(/^(\+234|0)[789]\d{9}$/, "Invalid Nigerian phone number")
            .optional(),
        bankName: z.string().max(120).optional(),
        bankAccountNo: z
            .string()
            .regex(/^\d{10}$/, "Bank account number must be 10 digits")
            .optional(),
        bankAccountName: z.string().max(120).optional(),
        bankCode: z.string().min(3).max(10).optional(),
    })
    .superRefine((value, ctx) => {
        const hasBankCode = typeof value.bankCode === "string";
        const hasBankAccountNo = typeof value.bankAccountNo === "string";
        const hasBankName = typeof value.bankName === "string";
        const hasBankAccountName = typeof value.bankAccountName === "string";
        const hasAnyBankField =
            hasBankCode || hasBankAccountNo || hasBankName || hasBankAccountName;

        if (hasAnyBankField && !hasBankCode) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["bankCode"],
                message: "Bank code is required when updating bank details",
            });
        }

        if (hasAnyBankField && !hasBankAccountNo) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["bankAccountNo"],
                message: "Bank account number is required when updating bank details",
            });
        }
    });

export const notificationPreferencesSchema = z
    .object({
        inAppEnabled: z.boolean().optional(),
        emailEnabled: z.boolean().optional(),
        smsEnabled: z.boolean().optional(),
    })
    .refine(
        (value) =>
            typeof value.inAppEnabled === "boolean" ||
            typeof value.emailEnabled === "boolean" ||
            typeof value.smsEnabled === "boolean",
        {
            message: "At least one preference field is required",
        }
    );

// ============================================================
// TYPE EXPORTS
// ============================================================

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateEscrowInput = z.infer<typeof createEscrowSchema>;
export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;
export type AdminUpdateDisputeStatusInput = z.infer<typeof adminUpdateDisputeStatusSchema>;
export type AdminUpdateKycInput = z.infer<typeof adminUpdateKycSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;
