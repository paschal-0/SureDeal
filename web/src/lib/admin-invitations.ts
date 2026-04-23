import crypto from "crypto";
import { AdminInvitationStatus, UserRole } from "@prisma/client";

export type AdminInviteResolvedState =
  | "valid_new"
  | "valid_existing"
  | "expired"
  | "revoked"
  | "used"
  | "invalid";

export function normalizeInvitationEmail(email: string) {
  return email.trim().toLowerCase();
}

export function generateAdminInvitationToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function hashAdminInvitationToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function invitationRoleLabel(role: UserRole) {
  if (role === UserRole.TRUST_ADMIN) return "Trust Admin";
  if (role === UserRole.OPS_ADMIN) return "Ops Admin";
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) return "Super Admin";
  if (role === UserRole.SELLER) return "Seller";
  return "Buyer";
}

export function resolveInvitationState(params: {
  invitation: {
    status: AdminInvitationStatus;
    expiresAt: Date | null;
  } | null;
  existingUserId?: string | null;
}) {
  if (!params.invitation) return "invalid" as const;

  if (params.invitation.status === AdminInvitationStatus.REVOKED) {
    return "revoked" as const;
  }
  if (params.invitation.status === AdminInvitationStatus.ACCEPTED) {
    return "used" as const;
  }

  if (params.invitation.expiresAt && params.invitation.expiresAt.getTime() <= Date.now()) {
    return "expired" as const;
  }

  return params.existingUserId ? ("valid_existing" as const) : ("valid_new" as const);
}

