/**
 * SureDeal — NextAuth Configuration
 */

import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { consumeRateLimit } from "./rate-limit";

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

                const rateLimit = consumeRateLimit({
                    key: `login:${email}:${ip}`,
                    limit: LOGIN_ATTEMPT_LIMIT,
                    windowMs: LOGIN_ATTEMPT_WINDOW_MS,
                });
                if (!rateLimit.allowed) {
                    return null;
                }

                const user = await db.user.findUnique({
                    where: { email },
                });

                if (!user || !user.password) {
                    return null;
                }

                const enforceEmailVerification =
                    process.env.ENFORCE_EMAIL_VERIFICATION === "1";
                if (enforceEmailVerification && !user.emailVerified) {
                    return null;
                }

                const isPasswordValid = await bcrypt.compare(
                    credentials.password as string,
                    user.password
                );

                if (!isPasswordValid) {
                    return null;
                }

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
            return token;
        },
        async session({ session, token }) {
            if (session.user) {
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
