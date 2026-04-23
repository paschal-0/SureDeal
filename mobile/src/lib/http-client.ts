import { API_BASE_URL } from "../config/env";
import { ApiError } from "./errors";

interface AuthAdapter {
  getAccessToken: () => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
}

async function parseJson(response: Response) {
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

async function execute<T>(
  path: string,
  init: RequestInit,
  accessToken: string | null
) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
  });

  const payload = await parseJson(response);
  return { response, payload: payload as T | null };
}

export async function apiFetchJson<T>(
  path: string,
  init: RequestInit = {},
  authAdapter?: AuthAdapter
) {
  const accessToken = authAdapter ? await authAdapter.getAccessToken() : null;
  let { response, payload } = await execute<T>(path, init, accessToken);

  if (response.status === 401 && authAdapter) {
    const refreshedAccessToken = await authAdapter.refreshAccessToken();
    if (refreshedAccessToken) {
      ({ response, payload } = await execute<T>(path, init, refreshedAccessToken));
    }
  }

  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ??
      `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, payload ?? undefined);
  }

  return payload as T;
}

