/**
 * POST /api/auth/register — Register a new user
 */

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { LEGAL_POLICY_VERSION } from "@/lib/legal";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { signUpSchema } from "@/lib/validations";

const REGISTRATION_CONFLICT_ERROR =
    "Unable to complete registration with the provided details. Try signing in or using different credentials.";

export async function POST(req: NextRequest) {
    try {
        const ip = getRequestIp(req.headers);
        const rateLimit = await consumeRateLimit({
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
        const validated = signUpSchema.parse({
            ...body,
            phone:
                typeof body?.phone === "string" && body.phone.trim().length === 0
                    ? undefined
                    : body?.phone,
        });
        const normalizedEmail = validated.email.trim().toLowerCase();

        // Check if email already exists
        const existingUser = await db.user.findUnique({
            where: { email: normalizedEmail },
        });

        if (existingUser) {
            return NextResponse.json(
                { error: REGISTRATION_CONFLICT_ERROR },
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
                    { error: REGISTRATION_CONFLICT_ERROR },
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
                termsAcceptedAt: new Date(),
                privacyAcceptedAt: new Date(),
                policyVersion:
                    validated.policyVersion?.trim() || LEGAL_POLICY_VERSION,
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

        const issued = await issueEmailVerificationOtp(normalizedEmail);
        const expiryMinutes = Math.max(
            Math.ceil((issued.expires.getTime() - Date.now()) / 60000),
            1
        );

        try {
            await sendEmail({
                to: normalizedEmail,
                subject: "Your SureDeal verification code",
                text: `Welcome to SureDeal.\n\nYour verification code is: ${issued.code}\n\nIt expires in ${expiryMinutes} minutes.`,
                html: `
                  <p>Welcome to SureDeal.</p>
                  <p>Please verify your email address with this code:</p>
                  <p style="font-size: 24px; font-weight: 700; letter-spacing: 0.2em;">${issued.code}</p>
                  <p>This code expires in ${expiryMinutes} minutes.</p>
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
                    "Account created successfully. Enter the OTP sent to your email to verify your account.",
                user,
                claimedEscrows: 0,
                verificationRequired: true,
                verificationChannel: "email_otp",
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

