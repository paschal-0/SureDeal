import { describe, expect, it } from "vitest";
import {
  adminUpdateKycSchema,
  adminUpdateDisputeStatusSchema,
  createEscrowSchema,
  forgotPasswordSchema,
  notificationPreferencesSchema,
  resetPasswordSchema,
  resolveDisputeSchema,
  signUpSchema,
  updateProfileSchema,
} from "./validations";

describe("validation schemas", () => {
  it("accepts valid signup payload", () => {
    const parsed = signUpSchema.parse({
      name: "John Doe",
      email: "john@example.com",
      phone: "08012345678",
      password: "StrongPass1",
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
});
