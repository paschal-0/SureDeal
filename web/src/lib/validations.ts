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
    acceptTerms: z.literal(true, {
        message: "You must accept the Terms of Service",
    }),
    acceptPrivacy: z.literal(true, {
        message: "You must accept the Privacy Policy",
    }),
    policyVersion: z.string().trim().min(4).max(40).optional(),
});

export const signInSchema = z.object({
    email: z.string().email("Invalid email address"),
    password: z.string().min(1, "Password is required"),
});

export const mobileSignInSchema = z.object({
    email: z.string().email("Invalid email address"),
    password: z.string().min(1, "Password is required"),
    otp: z
        .string()
        .trim()
        .regex(/^\d{6}$/, "OTP must be 6 digits")
        .optional(),
    deviceName: z.string().trim().min(1).max(120).optional(),
    deviceId: z.string().trim().min(4).max(256).optional(),
});

export const mobileRefreshSchema = z.object({
    refreshToken: z.string().trim().min(20, "refreshToken is required"),
    deviceName: z.string().trim().min(1).max(120).optional(),
    deviceId: z.string().trim().min(4).max(256).optional(),
});

export const mobileLogoutSchema = z.object({
    refreshToken: z.string().trim().min(20).optional(),
});

export const forgotPasswordSchema = z.object({
    email: z.string().email("Invalid email address"),
});

export const verifyEmailOtpSchema = z.object({
    email: z.string().email("Invalid email address"),
    code: z.string().regex(/^\d{6}$/, "Verification code must be 6 digits"),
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
    initiatorRole: z.enum(["BUYER", "SELLER"]).default("BUYER"),
    counterpartyEmail: z.string().email("Invalid counterparty email address").optional(),
    sellerEmail: z.string().email("Invalid seller email address").optional(),
    buyerEmail: z.string().email("Invalid buyer email address").optional(),
    deliveryDeadline: z.string().datetime().optional(),
    inspectionPeriod: z.number().min(1).max(14).default(3),
}).superRefine((value, ctx) => {
    if (value.initiatorRole === "BUYER") {
        if (!value.counterpartyEmail && !value.sellerEmail) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["counterpartyEmail"],
                message: "Seller email is required when initiating as buyer",
            });
        }
        return;
    }

    if (!value.counterpartyEmail && !value.buyerEmail) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["counterpartyEmail"],
            message: "Buyer email is required when initiating as seller",
        });
    }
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

export const createEscrowNoteSchema = z.object({
    content: z
        .string()
        .trim()
        .min(2, "Note must be at least 2 characters")
        .max(2000, "Note must not exceed 2000 characters"),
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

export const adminAssignDisputeSchema = z.object({
    disputeId: z.string().min(1),
    assigneeId: z.string().min(1).max(191).nullable(),
});

export const adminBulkAssignDisputesSchema = z.object({
    disputeIds: z.array(z.string().min(1)).min(1).max(100),
    assigneeId: z.string().min(1).max(191).nullable(),
});

export const adminEscalateDisputeSchema = z.object({
    disputeId: z.string().min(1),
    level: z.enum(["L1", "L2", "LEGAL_OPS"]),
    reason: z
        .string()
        .trim()
        .min(12, "Escalation reason must be at least 12 characters")
        .max(5000),
});

export const adminDisputeSecondaryReviewSchema = z.object({
    disputeId: z.string().min(1),
    decision: z.enum(["APPROVE", "BLOCK"]),
    note: z
        .string()
        .trim()
        .min(8, "Secondary review note must be at least 8 characters")
        .max(5000),
});

export const adminDisputeChecklistSchema = z.object({
    disputeId: z.string().min(1),
    timelineIntegrity: z.boolean(),
    evidenceCompleteness: z.boolean(),
    kycStatusVerified: z.boolean(),
    payoutHoldChecked: z.boolean(),
    note: z.string().trim().max(1000).optional(),
});

export const adminAutoRouteDisputesSchema = z.object({
    disputeIds: z.array(z.string().min(1)).min(1).max(100),
});

export const createDisputeMessageSchema = z.object({
    disputeId: z.string().min(1),
    message: z
        .string()
        .trim()
        .min(2, "Message must be at least 2 characters")
        .max(2000, "Message must not exceed 2000 characters"),
    attachmentIds: z.array(z.string().min(1).max(191)).max(8).optional(),
});

export const adminUpdateKycSchema = z.object({
    userId: z.string().min(1),
    kycStatus: z.enum(["NONE", "PENDING", "VERIFIED", "REJECTED"]),
    notes: z.string().max(1000).optional(),
});

export const startKycSessionSchema = z.object({
    bvn: z.string().trim().regex(/^\d{11}$/, "BVN must be 11 digits"),
    documentType: z.enum(["NIN", "PASSPORT", "DRIVERS_LICENSE", "VOTER_ID"]),
});

export const adminUpdateUserRoleSchema = z.object({
    userId: z.string().min(1),
    role: z.enum(["BUYER", "SELLER", "ADMIN", "SUPER_ADMIN", "TRUST_ADMIN", "OPS_ADMIN"]),
    notes: z
        .string()
        .trim()
        .min(8, "Reason note must be at least 8 characters")
        .max(1000),
});

export const adminUpdateUserStateSchema = z.object({
    userId: z.string().min(1),
    accountState: z.enum(["ACTIVE", "SUSPENDED", "BANNED"]),
    reason: z
        .string()
        .trim()
        .min(8, "Reason must be at least 8 characters")
        .max(1000),
});

export const adminFinalizeSecurityReviewSchema = z.object({
    userId: z.string().min(1),
    notes: z
        .string()
        .trim()
        .min(8, "Review note must be at least 8 characters")
        .max(1000),
});

export const adminCreateInvitationSchema = z.object({
    email: z.string().email("Invalid email address"),
    role: z.enum(["TRUST_ADMIN", "OPS_ADMIN", "SUPER_ADMIN"]),
    expiryHours: z.number().int().min(1).max(24 * 30).nullable().optional(),
    message: z
        .string()
        .trim()
        .max(1000, "Message must not exceed 1000 characters")
        .optional(),
});

export const adminInvitationTokenSchema = z.object({
    token: z.string().trim().min(16).max(256),
});

export const adminAcceptInvitationSchema = z
    .object({
        token: z.string().trim().min(16).max(256),
        fullName: z.string().trim().min(2).max(120).optional(),
        password: z
            .string()
            .min(8, "Password must be at least 8 characters")
            .regex(
                /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
                "Password must contain uppercase, lowercase, and a number"
            )
            .optional(),
    })
    .superRefine((value, ctx) => {
        const hasFullName = typeof value.fullName === "string";
        const hasPassword = typeof value.password === "string";
        if (hasFullName !== hasPassword) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: hasFullName ? ["password"] : ["fullName"],
                message: "Both fullName and password are required for new account acceptance",
            });
        }
});

// ============================================================
// USER PROFILE
// ============================================================

export const updateProfileSchema = z
    .object({
        name: z.string().min(2).max(100).optional(),
        bio: z.string().max(2000).optional(),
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
        pushEnabled: z.boolean().optional(),
    })
    .refine(
        (value) =>
            typeof value.inAppEnabled === "boolean" ||
            typeof value.emailEnabled === "boolean" ||
            typeof value.smsEnabled === "boolean" ||
            typeof value.pushEnabled === "boolean",
        {
            message: "At least one preference field is required",
        }
    );

// ============================================================
// TYPE EXPORTS
// ============================================================

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type MobileSignInInput = z.infer<typeof mobileSignInSchema>;
export type MobileRefreshInput = z.infer<typeof mobileRefreshSchema>;
export type MobileLogoutInput = z.infer<typeof mobileLogoutSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type VerifyEmailOtpInput = z.infer<typeof verifyEmailOtpSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateEscrowInput = z.infer<typeof createEscrowSchema>;
export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type CreateEscrowNoteInput = z.infer<typeof createEscrowNoteSchema>;
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;
export type AdminUpdateDisputeStatusInput = z.infer<typeof adminUpdateDisputeStatusSchema>;
export type AdminAssignDisputeInput = z.infer<typeof adminAssignDisputeSchema>;
export type AdminBulkAssignDisputesInput = z.infer<typeof adminBulkAssignDisputesSchema>;
export type AdminEscalateDisputeInput = z.infer<typeof adminEscalateDisputeSchema>;
export type AdminDisputeSecondaryReviewInput = z.infer<typeof adminDisputeSecondaryReviewSchema>;
export type AdminDisputeChecklistInput = z.infer<typeof adminDisputeChecklistSchema>;
export type AdminAutoRouteDisputesInput = z.infer<typeof adminAutoRouteDisputesSchema>;
export type AdminUpdateKycInput = z.infer<typeof adminUpdateKycSchema>;
export type StartKycSessionInput = z.infer<typeof startKycSessionSchema>;
export type AdminUpdateUserRoleInput = z.infer<typeof adminUpdateUserRoleSchema>;
export type AdminUpdateUserStateInput = z.infer<typeof adminUpdateUserStateSchema>;
export type AdminFinalizeSecurityReviewInput = z.infer<typeof adminFinalizeSecurityReviewSchema>;
export type AdminCreateInvitationInput = z.infer<typeof adminCreateInvitationSchema>;
export type AdminInvitationTokenInput = z.infer<typeof adminInvitationTokenSchema>;
export type AdminAcceptInvitationInput = z.infer<typeof adminAcceptInvitationSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;
