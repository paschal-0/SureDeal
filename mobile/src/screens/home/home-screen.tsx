import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../../context/auth-context";
import type { DeepLinkTarget } from "../../lib/deep-links";
import { getBackendHealth } from "../../lib/mobile-auth-api";
import { isApiError } from "../../lib/errors";
import type { PushRegistrationState } from "../../lib/push-notifications";
import type { MobileUser } from "../../types/auth";

type HealthPayload = {
  status: string;
  timestamp: string;
  checks?: {
    database?: string;
  };
};

interface HomeScreenProps {
  pushState?: PushRegistrationState;
  deepLinkTarget?: DeepLinkTarget | null;
  onClearDeepLink?: () => void;
}

function describePushState(state?: PushRegistrationState) {
  if (!state || state.status === "idle") return "Not started";
  if (state.status === "registering") return "Registering...";
  if (state.status === "registered") return "Registered";
  return `${state.status.toUpperCase()}: ${state.reason}`;
}

function describeDeepLinkTarget(target?: DeepLinkTarget | null) {
  if (!target) return "No deep link event yet.";
  if (target.type === "dashboard") return "Dashboard";
  if (target.type === "notifications") return "Notifications";
  if (target.type === "escrow") return `Escrow ${target.escrowId}`;
  return `Dispute ${target.disputeId}`;
}

export function HomeScreen({
  pushState,
  deepLinkTarget,
  onClearDeepLink,
}: HomeScreenProps) {
  const { user, signOut, refreshAccessToken, authorizedFetch, session } = useAuth();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [profile, setProfile] = useState<MobileUser | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [loadingMe, setLoadingMe] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setError(null);
    setLoadingHealth(true);
    try {
      const result = await getBackendHealth();
      setHealth(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Health check failed.");
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const loadMobileMe = useCallback(async () => {
    setError(null);
    setLoadingMe(true);
    try {
      const me = await authorizedFetch<{ user: MobileUser; sessionId: string }>(
        "/api/mobile/auth/me"
      );
      setProfile(me.user);
    } catch (loadError) {
      if (isApiError(loadError)) {
        setError(loadError.message);
      } else {
        setError(loadError instanceof Error ? loadError.message : "Request failed.");
      }
    } finally {
      setLoadingMe(false);
    }
  }, [authorizedFetch]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.brand}>SureDeal</Text>
          <Text style={styles.subtitle}>Authenticated Mobile Session</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Current User</Text>
          <Text style={styles.value}>{user?.name ?? "Unnamed user"}</Text>
          <Text style={styles.secondary}>
            {user?.email} | {user?.role} | KYC: {user?.kycStatus}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Session Expiry</Text>
          <Text style={styles.value}>
            Access: {new Date(session?.accessTokenExpiresAt ?? "").toLocaleString()}
          </Text>
          <Text style={styles.secondary}>
            Refresh: {new Date(session?.refreshTokenExpiresAt ?? "").toLocaleString()}
          </Text>
          <View style={styles.buttonRow}>
            <Pressable
              style={styles.secondaryButton}
              onPress={async () => {
                setError(null);
                const refreshed = await refreshAccessToken();
                if (!refreshed) {
                  setError("Session refresh failed. Please sign in again.");
                }
              }}
            >
              <Text style={styles.secondaryButtonText}>Refresh Token</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>API Checks</Text>
          <View style={styles.buttonRow}>
            <Pressable style={styles.secondaryButton} onPress={loadHealth}>
              <Text style={styles.secondaryButtonText}>Health</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={loadMobileMe}>
              <Text style={styles.secondaryButtonText}>/me</Text>
            </Pressable>
          </View>

          {loadingHealth || loadingMe ? (
            <ActivityIndicator color="#4f6600" style={styles.loader} />
          ) : null}

          {health ? (
            <Text style={styles.secondary}>
              Health: {health.status.toUpperCase()} | DB:{" "}
              {health.checks?.database ?? "unknown"}
            </Text>
          ) : null}

          {profile ? (
            <Text style={styles.secondary}>
              /me: {profile.email} ({profile.role})
            </Text>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Push + Deep Link</Text>
          <Text style={styles.secondary}>
            Push registration: {describePushState(pushState)}
          </Text>
          <Text style={styles.secondary}>
            Last deep link target: {describeDeepLinkTarget(deepLinkTarget)}
          </Text>
          {deepLinkTarget && onClearDeepLink ? (
            <View style={styles.buttonRow}>
              <Pressable style={styles.secondaryButton} onPress={onClearDeepLink}>
                <Text style={styles.secondaryButtonText}>Clear Deep Link</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable style={styles.button} onPress={signOut}>
          <Text style={styles.buttonText}>Sign Out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f8faf3",
  },
  container: {
    padding: 20,
    gap: 14,
  },
  header: {
    marginBottom: 6,
  },
  brand: {
    fontSize: 34,
    fontWeight: "800",
    color: "#191c18",
  },
  subtitle: {
    marginTop: 6,
    fontSize: 16,
    color: "#556152",
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 16,
    gap: 8,
  },
  label: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#747963",
    fontWeight: "700",
  },
  value: {
    fontSize: 16,
    color: "#191c18",
    fontWeight: "700",
  },
  secondary: {
    color: "#556152",
    fontSize: 13,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  secondaryButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#f9faf6",
  },
  secondaryButtonText: {
    fontSize: 13,
    color: "#3b4d00",
    fontWeight: "600",
  },
  loader: {
    marginTop: 8,
  },
  error: {
    color: "#ba1a1a",
    fontSize: 13,
  },
  button: {
    marginTop: 10,
    backgroundColor: "#c8f542",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#3b4d00",
    fontWeight: "700",
    fontSize: 15,
  },
});
