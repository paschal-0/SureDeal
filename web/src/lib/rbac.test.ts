import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ROLES,
  hasAdminPermission,
  hasAdminRole,
  hasAnyAdminPermission,
} from "./rbac";

describe("rbac", () => {
  it("recognizes admin-like roles", () => {
    expect(hasAdminRole(UserRole.ADMIN)).toBe(true);
    expect(hasAdminRole(UserRole.SUPER_ADMIN)).toBe(true);
    expect(hasAdminRole(UserRole.TRUST_ADMIN)).toBe(true);
    expect(hasAdminRole(UserRole.OPS_ADMIN)).toBe(true);
    expect(hasAdminRole(UserRole.BUYER)).toBe(false);
    expect(hasAdminRole("NOT_A_ROLE")).toBe(false);
  });

  it("assigns trust permissions correctly", () => {
    expect(hasAdminPermission(UserRole.TRUST_ADMIN, "DISPUTE_MANAGE")).toBe(true);
    expect(hasAdminPermission(UserRole.TRUST_ADMIN, "KYC_MANAGE")).toBe(true);
    expect(hasAdminPermission(UserRole.TRUST_ADMIN, "FINANCE_MANAGE")).toBe(false);
  });

  it("assigns ops permissions correctly", () => {
    expect(hasAdminPermission(UserRole.OPS_ADMIN, "FINANCE_MANAGE")).toBe(true);
    expect(hasAdminPermission(UserRole.OPS_ADMIN, "OPERATIONS_RUN")).toBe(true);
    expect(hasAdminPermission(UserRole.OPS_ADMIN, "MANAGE_USER_STATE")).toBe(true);
    expect(hasAdminPermission(UserRole.OPS_ADMIN, "DISPUTE_MANAGE")).toBe(false);
  });

  it("keeps legacy admin as full-access", () => {
    expect(hasAnyAdminPermission(UserRole.ADMIN, ["DISPUTE_MANAGE"])).toBe(true);
    expect(hasAnyAdminPermission(UserRole.ADMIN, ["KYC_MANAGE"])).toBe(true);
    expect(hasAnyAdminPermission(UserRole.ADMIN, ["FINANCE_MANAGE"])).toBe(true);
    expect(hasAnyAdminPermission(UserRole.ADMIN, ["MANAGE_USER_ROLES"])).toBe(true);
  });

  it("exports every elevated role", () => {
    expect(ADMIN_ROLES).toEqual([
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.TRUST_ADMIN,
      UserRole.OPS_ADMIN,
    ]);
  });
});
