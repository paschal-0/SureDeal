import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { API_BASE_URL } from "../config/env";
import { resolveMobileDeviceContext } from "../lib/device";
import { ApiError } from "../lib/errors";
import { apiFetchJson } from "../lib/http-client";
import {
  getMobileMe,
  loginMobile,
  logoutMobile,
  refreshMobile,
} from "../lib/mobile-auth-api";
import { unregisterMobilePushSubscription } from "../lib/push-notifications";
import {
  clearSession,
  loadSession,
  saveSession,
} from "../lib/storage/session-store";
import type { MobileSession, MobileUser } from "../types/auth";

type AuthStatus = "bootstrapping" | "authenticated" | "unauthenticated";
type AuthorizedFetcher = <T>(path: string, init?: RequestInit) => Promise<T>;

interface SignInInput {
  email: string;
  password: string;
  otp?: string;
}

interface AuthContextValue {
  status: AuthStatus;
  user: MobileUser | null;
  session: MobileSession | null;
  apiBaseUrl: string;
  error: string | null;
  signIn: (input: SignInInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
  authorizedFetch: AuthorizedFetcher;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Unexpected error occurred.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("bootstrapping");
  const [session, setSession] = useState<MobileSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<MobileSession | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const applySession = useCallback(async (nextSession: MobileSession | null) => {
    sessionRef.current = nextSession;
    setSession(nextSession);

    if (nextSession) {
      setStatus("authenticated");
      await saveSession(nextSession);
      return;
    }

    setStatus("unauthenticated");
    await clearSession();
  }, []);

  const refreshAccessToken = useCallback(async () => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const activeSession = sessionRef.current;
    if (!activeSession) return null;

    refreshPromiseRef.current = (async () => {
      try {
        const deviceContext = await resolveMobileDeviceContext();
        const refreshed = await refreshMobile({
          refreshToken: activeSession.refreshToken,
          ...deviceContext,
        });

        await applySession(refreshed);
        return refreshed.accessToken;
      } catch {
        await applySession(null);
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    return refreshPromiseRef.current;
  }, [applySession]);

  const restoreSession = useCallback(async () => {
    const storedSession = await loadSession();
    if (!storedSession) {
      await applySession(null);
      return;
    }

    sessionRef.current = storedSession;
    setSession(storedSession);
    setStatus("authenticated");

    try {
      const me = await getMobileMe(storedSession.accessToken);
      const nextSession = { ...storedSession, user: me.user };
      await applySession(nextSession);
    } catch (error) {
      const refreshedToken = await refreshAccessToken();
      if (!refreshedToken) {
        await applySession(null);
        return;
      }

      const latest = sessionRef.current;
      if (!latest) {
        await applySession(null);
        return;
      }

      try {
        const me = await getMobileMe(latest.accessToken);
        await applySession({ ...latest, user: me.user });
      } catch {
        await applySession(null);
      }
    }
  }, [applySession, refreshAccessToken]);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        await restoreSession();
      } finally {
        if (!mounted) return;
        setStatus((prev) => (prev === "bootstrapping" ? "unauthenticated" : prev));
      }
    })();

    return () => {
      mounted = false;
    };
  }, [restoreSession]);

  const signIn = useCallback(
    async (input: SignInInput) => {
      setError(null);
      const deviceContext = await resolveMobileDeviceContext();

      try {
        const nextSession = await loginMobile({
          ...input,
          ...deviceContext,
        });
        await applySession(nextSession);
      } catch (authError) {
        const message = toErrorMessage(authError);
        setError(message);
        throw authError;
      }
    },
    [applySession]
  );

  const signOut = useCallback(async () => {
    const currentSession = sessionRef.current;
    setError(null);

    try {
      if (currentSession) {
        await unregisterMobilePushSubscription(currentSession.accessToken).catch(
          () => null
        );
        await logoutMobile(
          { refreshToken: currentSession.refreshToken },
          currentSession.accessToken
        );
      }
    } catch {
      // Ignore network errors on logout to avoid trapping user in session.
    } finally {
      await applySession(null);
    }
  }, [applySession]);

  const authorizedFetch = useCallback<AuthorizedFetcher>(
    async <T,>(path: string, init: RequestInit = {}) => {
      return apiFetchJson<T>(path, init, {
        getAccessToken: async () => sessionRef.current?.accessToken ?? null,
        refreshAccessToken,
      });
    },
    [refreshAccessToken]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      session,
      apiBaseUrl: API_BASE_URL,
      error,
      signIn,
      signOut,
      refreshAccessToken,
      authorizedFetch,
      clearError: () => setError(null),
    }),
    [authorizedFetch, error, refreshAccessToken, session, signIn, signOut, status]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
