import type {
  KycSessionResponse,
  NotificationPreferencesResponse,
  UserProfileResponse,
} from "../../types/domain";
import type { AuthorizedFetch } from "./escrows";

export async function getUserProfile(authorizedFetch: AuthorizedFetch) {
  return authorizedFetch<UserProfileResponse>("/api/users/me");
}

export async function updateUserProfile(
  authorizedFetch: AuthorizedFetch,
  input: {
    name?: string;
    bio?: string;
    phone?: string;
    bankCode?: string;
    bankAccountNo?: string;
  }
) {
  return authorizedFetch<UserProfileResponse>("/api/users/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function getNotificationPreferences(authorizedFetch: AuthorizedFetch) {
  return authorizedFetch<NotificationPreferencesResponse>(
    "/api/users/me/notification-preferences"
  );
}

export async function updateNotificationPreferences(
  authorizedFetch: AuthorizedFetch,
  input: {
    inAppEnabled?: boolean;
    emailEnabled?: boolean;
    smsEnabled?: boolean;
    pushEnabled?: boolean;
  }
) {
  return authorizedFetch<NotificationPreferencesResponse>(
    "/api/users/me/notification-preferences",
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }
  );
}

export async function setupMfa(authorizedFetch: AuthorizedFetch) {
  return authorizedFetch<{ message: string; secret: string; otpauthUri: string }>(
    "/api/users/me/mfa/setup",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    }
  );
}

export async function enableMfa(authorizedFetch: AuthorizedFetch, code: string) {
  return authorizedFetch<{ message: string }>("/api/users/me/mfa/enable", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

export async function disableMfa(authorizedFetch: AuthorizedFetch, code: string) {
  return authorizedFetch<{ message: string }>("/api/users/me/mfa/disable", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
}

export async function updatePassword(
  authorizedFetch: AuthorizedFetch,
  input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }
) {
  return authorizedFetch<{ message: string }>("/api/users/me/password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function getKycSession(authorizedFetch: AuthorizedFetch) {
  return authorizedFetch<KycSessionResponse>("/api/kyc/session");
}

export async function startKycSession(
  authorizedFetch: AuthorizedFetch,
  input: {
    bvn: string;
    documentType: "NIN" | "PASSPORT" | "DRIVERS_LICENSE" | "VOTER_ID";
  }
) {
  return authorizedFetch<KycSessionResponse>("/api/kyc/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

