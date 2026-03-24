import crypto from "crypto";
import { db } from "./db";

const EMAIL_VERIFICATION_PREFIX = "email_verify";
const PASSWORD_RESET_PREFIX = "password_reset";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function tokenIdentifier(prefix: string, email: string) {
  return `${prefix}:${normalizeEmail(email)}`;
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function tokenValue(prefix: string, token: string) {
  return `${prefix}:${hashToken(token)}`;
}

function randomToken() {
  return crypto.randomBytes(32).toString("hex");
}

async function issueToken(params: {
  prefix: string;
  email: string;
  expiresInMinutes: number;
}) {
  const token = randomToken();
  const identifier = tokenIdentifier(params.prefix, params.email);
  const storedToken = tokenValue(params.prefix, token);
  const expires = new Date(Date.now() + params.expiresInMinutes * 60 * 1000);

  await db.verificationToken.deleteMany({
    where: { identifier },
  });

  await db.verificationToken.create({
    data: {
      identifier,
      token: storedToken,
      expires,
    },
  });

  return { token, expires };
}

async function consumeToken(params: {
  prefix: string;
  email: string;
  token: string;
}) {
  const identifier = tokenIdentifier(params.prefix, params.email);
  const storedToken = tokenValue(params.prefix, params.token);
  const now = new Date();

  const result = await db.verificationToken.deleteMany({
    where: {
      identifier,
      token: storedToken,
      expires: { gt: now },
    },
  });

  return result.count > 0;
}

export async function issueEmailVerificationToken(email: string) {
  return issueToken({
    prefix: EMAIL_VERIFICATION_PREFIX,
    email,
    expiresInMinutes: 24 * 60,
  });
}

export async function verifyEmailToken(email: string, token: string) {
  const consumed = await consumeToken({
    prefix: EMAIL_VERIFICATION_PREFIX,
    email,
    token,
  });

  if (!consumed) return false;

  const normalized = normalizeEmail(email);
  const update = await db.user.updateMany({
    where: { email: normalized },
    data: { emailVerified: new Date() },
  });

  return update.count > 0;
}

export async function issuePasswordResetToken(email: string) {
  return issueToken({
    prefix: PASSWORD_RESET_PREFIX,
    email,
    expiresInMinutes: 60,
  });
}

export async function consumePasswordResetToken(email: string, token: string) {
  return consumeToken({
    prefix: PASSWORD_RESET_PREFIX,
    email,
    token,
  });
}
