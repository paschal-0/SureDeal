import type { AccountState, UserRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role?: UserRole;
    } & DefaultSession["user"];
  }

  interface User {
    role?: UserRole;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    accountState?: AccountState;
    emailVerifiedAt?: string;
    blocked?: boolean;
    blockedReason?:
      | "USER_NOT_FOUND"
      | "ACCOUNT_INACTIVE"
      | "EMAIL_UNVERIFIED_FOR_ADMIN";
  }
}
