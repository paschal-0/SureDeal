/**
 * SureDeal — NextAuth Configuration
 */

import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { AccountState, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { decryptNullable } from "./encryption";
import { consumeRateLimit } from "./rate-limit";
import { hasAdminRole } from "./rbac";
import { runRiskAssessment } from "./risk-engine";
import { verifyTotpCode } from "./totp";

const LOGIN_ATTEMPT_LIMIT = 10;
const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export const { handlers, signIn, signOut, auth } = NextAuth({
    adapter: PrismaAdapter(db),
    session: { strategy: "jwt" },
    pages: {
        signIn: "/auth/login",
        newUser: "/auth/register",
        error: "/auth/error",
    },
    providers: [
        Credentials({
            name: "credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
                otp: { label: "OTP", type: "text" },
            },
            async authorize(credentials, request) {
                if (!credentials?.email || !credentials?.password) {
                    return null;
                }

                const email = String(credentials.email).trim().toLowerCase();
                const ip =
                    request?.headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
                    request?.headers?.get("x-real-ip") ||
                    "unknown";

                const rateLimit = await consumeRateLimit({
                    key: `login:${email}:${ip}`,
                    limit: LOGIN_ATTEMPT_LIMIT,
                    windowMs: LOGIN_ATTEMPT_WINDOW_MS,
                });
                if (!rateLimit.allowed) {
                    return null;
                }

                const user = await db.user.findUnique({
                    where: { email },
                    select: {
                        id: true,
                        email: true,
                        name: true,
                        image: true,
                        role: true,
                        password: true,
                        accountState: true,
                        emailVerified: true,
                        mfaEnabled: true,
                        mfaSecret: true,
                    },
                });

                if (!user || !user.password) {
                    return null;
                }

                const hasVerifiedEmail = Boolean(user.emailVerified);
                if (hasAdminRole(user.role) && !hasVerifiedEmail) {
                    return null;
                }

                const enforceEmailVerification =
                    process.env.ENFORCE_EMAIL_VERIFICATION === "1";
                if (enforceEmailVerification && !hasVerifiedEmail) {
                    return null;
                }

                const isPasswordValid = await bcrypt.compare(
                    credentials.password as string,
                    user.password
                );

                if (!isPasswordValid) {
                    return null;
                }

                if (user.mfaEnabled) {
                    const otp = String(credentials.otp || "").trim();
                    const mfaSecret = decryptNullable(user.mfaSecret);
                    if (!mfaSecret || !verifyTotpCode(mfaSecret, otp)) {
                        return null;
                    }
                }

                if ((user.accountState ?? AccountState.ACTIVE) !== AccountState.ACTIVE) {
                    return null;
                }

                const riskDecision = await runRiskAssessment({
                    event: "LOGIN_ATTEMPT",
                    actorId: user.id,
                    ipAddress: ip,
                    userAgent: request?.headers?.get("user-agent") || undefined,
                    source: "auth.credentials.authorize",
                });
                if (riskDecision.action !== "ALLOW") {
                    return null;
                }

                await db.user.update({
                    where: { id: user.id },
                    data: { lastLoginAt: new Date() },
                });

                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    image: user.image,
                    role: user.role,
                };
            },
        }),
    ],
    callbacks: {
        async jwt({ token, user }) {
            if (user) {
                token.id = user.id!;
                token.role = user.role as UserRole | undefined;
            }

            if (typeof token.id !== "string" || token.id.length === 0) {
                return token;
            }

            const currentUser = await db.user.findUnique({
                where: { id: token.id },
                select: {
                    id: true,
                    role: true,
                    accountState: true,
                    emailVerified: true,
                },
            });

            if (!currentUser) {
                token.id = undefined;
                token.role = undefined;
                token.blocked = true;
                token.blockedReason = "USER_NOT_FOUND";
                token.accountState = undefined;
                token.emailVerifiedAt = undefined;
                return token;
            }

            const requiresVerifiedAdminEmail =
                hasAdminRole(currentUser.role) && !currentUser.emailVerified;
            const blocked =
                currentUser.accountState !== AccountState.ACTIVE ||
                requiresVerifiedAdminEmail;

            token.role = currentUser.role;
            token.accountState = currentUser.accountState;
            token.emailVerifiedAt = currentUser.emailVerified
                ? currentUser.emailVerified.toISOString()
                : undefined;
            token.blocked = blocked;
            token.blockedReason = blocked
                ? currentUser.accountState !== AccountState.ACTIVE
                    ? "ACCOUNT_INACTIVE"
                    : "EMAIL_UNVERIFIED_FOR_ADMIN"
                : undefined;

            return token;
        },
        async session({ session, token }) {
            if (session.user) {
                if (
                    token.blocked ||
                    typeof token.id !== "string" ||
                    token.id.length === 0
                ) {
                    session.user.id = "";
                    session.user.role = undefined;
                    return session;
                }

                if (typeof token.id === "string") {
                    session.user.id = token.id;
                }
                if (
                    typeof token.role === "string" &&
                    Object.values(UserRole).includes(token.role as UserRole)
                ) {
                    session.user.role = token.role as UserRole;
                }
            }
            return session;
        },
    },
});

