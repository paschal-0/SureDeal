export type MobileRole = "BUYER" | "SELLER";

export type KycStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";

export interface MobileUser {
  id: string;
  email: string;
  name: string | null;
  role: MobileRole;
  kycStatus: KycStatus;
}

export interface MobileSessionTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface MobileSession extends MobileSessionTokens {
  user: MobileUser;
}

export interface MobileLoginPayload {
  email: string;
  password: string;
  otp?: string;
  deviceName?: string;
  deviceId?: string;
}

export interface MobileRefreshPayload {
  refreshToken: string;
  deviceName?: string;
  deviceId?: string;
}

export interface MobileLogoutPayload {
  refreshToken?: string;
}

export interface MobileRegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  acceptTerms: true;
  acceptPrivacy: true;
}

export interface MobileRegisterResponse {
  message: string;
  verificationRequired?: boolean;
  verificationChannel?: string;
}

export interface MobileForgotPasswordPayload {
  email: string;
}

export interface MobileForgotPasswordResponse {
  message: string;
}

export interface MobileResetPasswordPayload {
  email: string;
  token: string;
  password: string;
  confirmPassword: string;
}

export interface MobileResetPasswordResponse {
  message: string;
}

export interface MobileVerifyEmailPayload {
  email: string;
  code: string;
}

export interface MobileVerifyEmailResponse {
  message: string;
  claimedEscrows?: number;
}
