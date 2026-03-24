/**
 * POST /api/auth/register — Register a new user
 */

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { issueEmailVerificationToken } from "@/lib/auth-tokens";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { signUpSchema } from "@/lib/validations";

export async function POST(req: NextRequest) {
    try {
        const ip = getRequestIp(req.headers);
        const rateLimit = consumeRateLimit({
            key: `register:${ip}`,
            limit: 8,
            windowMs: 15 * 60 * 1000,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many sign-up attempts. Please try again later." },
                { status: 429 }
            );
        }

        const body = await req.json();
        const validated = signUpSchema.parse(body);
        const normalizedEmail = validated.email.trim().toLowerCase();

        // Check if email already exists
        const existingUser = await db.user.findUnique({
            where: { email: normalizedEmail },
        });

        if (existingUser) {
            return NextResponse.json(
                { error: "An account with this email already exists" },
                { status: 409 }
            );
        }

        // Check if phone already exists
        if (validated.phone) {
            const existingPhone = await db.user.findUnique({
                where: { phone: validated.phone },
            });
            if (existingPhone) {
                return NextResponse.json(
                    { error: "An account with this phone number already exists" },
                    { status: 409 }
                );
            }
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(validated.password, 12);

        // Create user
        const user = await db.user.create({
            data: {
                name: validated.name,
                email: normalizedEmail,
                phone: validated.phone,
                password: hashedPassword,
            },
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                createdAt: true,
            },
        });

        const issued = await issueEmailVerificationToken(normalizedEmail);
        const requestOrigin = (() => {
            try {
                return new URL(req.url).origin;
            } catch {
                return "http://localhost:3000";
            }
        })();
        const appUrl =
            process.env.NEXT_PUBLIC_APP_URL ||
            process.env.NEXTAUTH_URL ||
            requestOrigin;
        const verificationLink = `${appUrl}/auth/verify-email?email=${encodeURIComponent(
            normalizedEmail
        )}&token=${issued.token}`;

        try {
            await sendEmail({
                to: normalizedEmail,
                subject: "Verify your SureDeal email address",
                text: `Welcome to SureDeal.\n\nVerify your email by visiting: ${verificationLink}\n\nThis link expires in 24 hours.`,
                html: `
                  <p>Welcome to SureDeal.</p>
                  <p>Please verify your email address by clicking the link below:</p>
                  <p><a href="${verificationLink}">Verify Email</a></p>
                  <p>This link expires in 24 hours.</p>
                `,
            });
        } catch (mailError) {
            logger.warn("Email verification dispatch failed", {
                userId: user.id,
                email: normalizedEmail,
                error: mailError instanceof Error ? mailError.message : "unknown",
            });
        }

        return NextResponse.json(
            {
                message:
                    "Account created successfully. Check your email to verify your account.",
                user,
                verificationRequired: true,
            },
            { status: 201 }
        );
    } catch (error) {
        if (error instanceof Error && error.name === "ZodError") {
            return NextResponse.json(
                { error: "Validation failed", details: error },
                { status: 400 }
            );
        }
        logger.error("Registration error", {
            error: error instanceof Error ? error.message : "unknown",
        });
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
