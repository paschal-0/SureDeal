const defaultApiBaseUrl = "http://10.0.2.2:3000";

function sanitizeBaseUrl(value?: string) {
  if (!value) return null;
  const normalized = value.trim().replace(/\/+$/, "");
  return normalized.length > 0 ? normalized : null;
}

export const API_BASE_URL =
  sanitizeBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL) ?? defaultApiBaseUrl;

export const MOBILE_APP_NAME = "SureDeal Mobile";

