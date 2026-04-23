import crypto from "crypto";
import { db } from "./db";

const EMAIL_VERIFICATION_PREFIX = "email_verify";
const EMAIL_VERIFICATION_OTP_PREFIX = "email_verify_otp";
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

function tokenValue(prefix: string, email: string, token: string) {
  const identifier = tokenIdentifier(prefix, email);
  return `${prefix}:${hashToken(`${identifier}:${token}`)}`;
}

function legacyTokenValue(prefix: string, token: string) {
  return `${prefix}:${hashToken(token)}`;
}

function randomToken() {
  return crypto.randomBytes(32).toString("hex");
}

function randomNumericCode(length: number) {
  const upperBound = 10 ** length;
  const random = crypto.randomInt(0, upperBound);
  return random.toString().padStart(length, "0");
}

async function issueToken(params: {
  prefix: string;
  email: string;
  expiresInMinutes: number;
  tokenFactory?: () => string;
}) {
  const token = params.tokenFactory ? params.tokenFactory() : randomToken();
  const identifier = tokenIdentifier(params.prefix, params.email);
  const storedToken = tokenValue(params.prefix, params.email, token);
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
  const storedTokens = [
    tokenValue(params.prefix, params.email, params.token),
    legacyTokenValue(params.prefix, params.token),
  ];
  const now = new Date();

  const result = await db.verificationToken.deleteMany({
    where: {
      identifier,
      token: { in: storedTokens },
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

export async function issueEmailVerificationOtp(email: string) {
  const issued = await issueToken({
    prefix: EMAIL_VERIFICATION_OTP_PREFIX,
    email,
    expiresInMinutes: 15,
    tokenFactory: () => randomNumericCode(6),
  });

  return {
    code: issued.token,
    expires: issued.expires,
  };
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

export async function verifyEmailOtp(email: string, code: string) {
  const consumed = await consumeToken({
    prefix: EMAIL_VERIFICATION_OTP_PREFIX,
    email,
    token: code,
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
