import { describe, expect, it } from "vitest";
import {
  adminAcceptInvitationSchema,
  adminAssignDisputeSchema,
  adminCreateInvitationSchema,
  adminFinalizeSecurityReviewSchema,
  adminInvitationTokenSchema,
  adminUpdateKycSchema,
  adminUpdateUserStateSchema,
  adminUpdateUserRoleSchema,
  adminUpdateDisputeStatusSchema,
  createEscrowSchema,
  createEscrowNoteSchema,
  forgotPasswordSchema,
  notificationPreferencesSchema,
  resetPasswordSchema,
  resolveDisputeSchema,
  signUpSchema,
  updateProfileSchema,
  verifyEmailOtpSchema,
} from "./validations";

describe("validation schemas", () => {
  it("accepts valid signup payload", () => {
    const parsed = signUpSchema.parse({
      name: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      password: "StrongPass1",
      acceptTerms: true,
      acceptPrivacy: true,
    });

    expect(parsed.email).toBe("john@example.com");
  });

  it("rejects weak password", () => {
    expect(() =>
      signUpSchema.parse({
        name: "John Doe",
        email: "john@example.com",
        password: "weakpass",
      })
    ).toThrow();
  });

  it("enforces escrow minimum amount", () => {
    expect(() =>
      createEscrowSchema.parse({
        title: "Phone purchase",
        amount: 499,
        currency: "NGN",
        category: "PRODUCT",
        sellerEmail: "seller@example.com",
      })
    ).toThrow();
  });

  it("requires buyer email when seller initiates escrow", () => {
    expect(() =>
      createEscrowSchema.parse({
        title: "Website build",
        amount: 2500,
        currency: "NGN",
        category: "SERVICE",
        initiatorRole: "SELLER",
      })
    ).toThrow();
  });

  it("accepts seller-initiated escrow payload", () => {
    const parsed = createEscrowSchema.parse({
      title: "Website build",
      amount: 2500,
      currency: "NGN",
      category: "SERVICE",
      initiatorRole: "SELLER",
      counterpartyEmail: "buyer@example.com",
    });

    expect(parsed.initiatorRole).toBe("SELLER");
  });

  it("accepts dispute resolution payload", () => {
    const parsed = resolveDisputeSchema.parse({
      disputeId: "dsp_123",
      decision: "RESOLVED_SELLER",
      notes: "Evidence confirms delivery.",
    });
    expect(parsed.decision).toBe("RESOLVED_SELLER");
  });

  it("validates profile bank account format", () => {
    expect(() =>
      updateProfileSchema.parse({
        bankAccountNo: "12345",
      })
    ).toThrow();
  });

  it("requires bank code when bank account number is provided", () => {
    expect(() =>
      updateProfileSchema.parse({
        bankAccountNo: "0123456789",
      })
    ).toThrow();
  });

  it("accepts complete bank profile fields", () => {
    const parsed = updateProfileSchema.parse({
      bankCode: "058",
      bankAccountNo: "0123456789",
      bankName: "Guaranty Trust Bank",
    });
    expect(parsed.bankCode).toBe("058");
  });

  it("accepts forgot-password payload", () => {
    const parsed = forgotPasswordSchema.parse({
      email: "john@example.com",
    });
    expect(parsed.email).toBe("john@example.com");
  });

  it("accepts valid email OTP payload", () => {
    const parsed = verifyEmailOtpSchema.parse({
      email: "john@example.com",
      code: "123456",
    });
    expect(parsed.code).toBe("123456");
  });

  it("rejects invalid email OTP payload", () => {
    expect(() =>
      verifyEmailOtpSchema.parse({
        email: "john@example.com",
        code: "12ab56",
      })
    ).toThrow();
  });

  it("requires password confirmation match for reset payload", () => {
    expect(() =>
      resetPasswordSchema.parse({
        email: "john@example.com",
        token: "1234567890123456789012345",
        password: "StrongPass1",
        confirmPassword: "StrongPass2",
      })
    ).toThrow();
  });

  it("accepts notification preference updates", () => {
    const parsed = notificationPreferencesSchema.parse({
      emailEnabled: false,
      smsEnabled: true,
    });
    expect(parsed.smsEnabled).toBe(true);
  });

  it("rejects empty notification preference updates", () => {
    expect(() => notificationPreferencesSchema.parse({})).toThrow();
  });

  it("accepts admin KYC update payload", () => {
    const parsed = adminUpdateKycSchema.parse({
      userId: "usr_1",
      kycStatus: "VERIFIED",
      notes: "Document checks completed.",
    });
    expect(parsed.kycStatus).toBe("VERIFIED");
  });

  it("accepts admin dispute status update payload", () => {
    const parsed = adminUpdateDisputeStatusSchema.parse({
      disputeId: "dsp_1",
      status: "EVIDENCE_REQUESTED",
      notes: "Upload delivery receipt.",
    });
    expect(parsed.status).toBe("EVIDENCE_REQUESTED");
  });

  it("accepts admin dispute assignment payload", () => {
    const parsed = adminAssignDisputeSchema.parse({
      disputeId: "dsp_1",
      assigneeId: "admin_1",
    });
    expect(parsed.assigneeId).toBe("admin_1");
  });

  it("accepts admin dispute unassignment payload", () => {
    const parsed = adminAssignDisputeSchema.parse({
      disputeId: "dsp_1",
      assigneeId: null,
    });
    expect(parsed.assigneeId).toBeNull();
  });

  it("accepts escrow note payload", () => {
    const parsed = createEscrowNoteSchema.parse({
      content: "Delivery is scheduled for tomorrow morning.",
    });
    expect(parsed.content).toContain("Delivery");
  });

  it("accepts admin user role updates", () => {
    const parsed = adminUpdateUserRoleSchema.parse({
      userId: "usr_1",
      role: "TRUST_ADMIN",
      notes: "Promoted for dispute desk coverage",
    });
    expect(parsed.role).toBe("TRUST_ADMIN");
  });

  it("requires reason note for admin role updates", () => {
    expect(() =>
      adminUpdateUserRoleSchema.parse({
        userId: "usr_1",
        role: "TRUST_ADMIN",
      })
    ).toThrow();
  });

  it("accepts admin account-state updates", () => {
    const parsed = adminUpdateUserStateSchema.parse({
      userId: "usr_1",
      accountState: "SUSPENDED",
      reason: "Repeated policy violations detected.",
    });
    expect(parsed.accountState).toBe("SUSPENDED");
  });

  it("accepts security review finalization payload", () => {
    const parsed = adminFinalizeSecurityReviewSchema.parse({
      userId: "usr_1",
      notes: "Risk review completed with no further action required.",
    });
    expect(parsed.userId).toBe("usr_1");
  });

  it("accepts admin invitation creation payload", () => {
    const parsed = adminCreateInvitationSchema.parse({
      email: "ops@example.com",
      role: "OPS_ADMIN",
      expiryHours: 72,
      message: "You will handle finance operations exceptions.",
    });
    expect(parsed.role).toBe("OPS_ADMIN");
  });

  it("accepts admin invitation token payload", () => {
    const parsed = adminInvitationTokenSchema.parse({
      token: "abcd1234abcd1234abcd1234abcd1234",
    });
    expect(parsed.token).toContain("abcd");
  });

  it("accepts existing-account invitation acceptance payload", () => {
    const parsed = adminAcceptInvitationSchema.parse({
      token: "abcd1234abcd1234abcd1234abcd1234",
    });
    expect(parsed.token).toContain("abcd");
  });

  it("accepts new-account invitation acceptance payload", () => {
    const parsed = adminAcceptInvitationSchema.parse({
      token: "abcd1234abcd1234abcd1234abcd1234",
      fullName: "Jane Ops",
      password: "StrongPass1",
    });
    expect(parsed.fullName).toBe("Jane Ops");
  });

  it("rejects blank escrow note payload", () => {
    expect(() => createEscrowNoteSchema.parse({ content: "" })).toThrow();
  });
});
