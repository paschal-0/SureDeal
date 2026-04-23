import { API_BASE_URL } from "../config/env";
import { ApiError } from "./errors";
import type {
  MobileForgotPasswordPayload,
  MobileForgotPasswordResponse,
  MobileLoginPayload,
  MobileLogoutPayload,
  MobileRefreshPayload,
  MobileRegisterPayload,
  MobileRegisterResponse,
  MobileResetPasswordPayload,
  MobileResetPasswordResponse,
  MobileSession,
  MobileSessionTokens,
  MobileUser,
  MobileVerifyEmailPayload,
  MobileVerifyEmailResponse,
} from "../types/auth";

async function parseJsonSafely(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return null;
  }

  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function postJson<T>(path: string, body: unknown, accessToken?: string) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const payload = await parseJsonSafely(response);
  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ??
      `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, payload ?? undefined);
  }

  return payload as T;
}

async function getJson<T>(path: string, accessToken?: string) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
  });

  const payload = await parseJsonSafely(response);
  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ??
      `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, payload ?? undefined);
  }

  return payload as T;
}

interface MobileAuthSuccessResponse extends MobileSessionTokens {
  tokenType: "Bearer";
  user: MobileUser;
}

export async function loginMobile(payload: MobileLoginPayload) {
  const response = await postJson<MobileAuthSuccessResponse>(
    "/api/mobile/auth/login",
    payload
  );

  return {
    accessToken: response.accessToken,
    accessTokenExpiresAt: response.accessTokenExpiresAt,
    refreshToken: response.refreshToken,
    refreshTokenExpiresAt: response.refreshTokenExpiresAt,
    user: response.user,
  } satisfies MobileSession;
}

export async function refreshMobile(payload: MobileRefreshPayload) {
  const response = await postJson<MobileAuthSuccessResponse>(
    "/api/mobile/auth/refresh",
    payload
  );

  return {
    accessToken: response.accessToken,
    accessTokenExpiresAt: response.accessTokenExpiresAt,
    refreshToken: response.refreshToken,
    refreshTokenExpiresAt: response.refreshTokenExpiresAt,
    user: response.user,
  } satisfies MobileSession;
}

export async function logoutMobile(
  payload: MobileLogoutPayload,
  accessToken?: string
) {
  return postJson<{ message: string; revoked: boolean }>(
    "/api/mobile/auth/logout",
    payload,
    accessToken
  );
}

export async function getMobileMe(accessToken: string) {
  return getJson<{ user: MobileUser; sessionId: string }>(
    "/api/mobile/auth/me",
    accessToken
  );
}

export async function registerMobile(payload: MobileRegisterPayload) {
  return postJson<MobileRegisterResponse>("/api/auth/register", payload);
}

export async function requestPasswordResetMobile(
  payload: MobileForgotPasswordPayload
) {
  return postJson<MobileForgotPasswordResponse>(
    "/api/auth/forgot-password",
    payload
  );
}

export async function resetPasswordMobile(payload: MobileResetPasswordPayload) {
  return postJson<MobileResetPasswordResponse>(
    "/api/auth/reset-password",
    payload
  );
}

export async function verifyEmailMobile(payload: MobileVerifyEmailPayload) {
  return postJson<MobileVerifyEmailResponse>("/api/auth/verify-email", payload);
}

export async function resendVerifyEmailMobile(payload: { email: string }) {
  return postJson<{ message: string }>("/api/auth/verify-email/resend", payload);
}

export async function getBackendHealth() {
  return getJson<{
    status: string;
    timestamp: string;
    checks?: { database?: string };
  }>("/api/health");
}
