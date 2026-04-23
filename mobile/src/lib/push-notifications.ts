import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { API_BASE_URL, MOBILE_APP_NAME } from "../config/env";
import { resolveMobileDeviceContext } from "./device";
import {
  clearExpoPushToken,
  loadExpoPushToken,
  saveExpoPushToken,
} from "./storage/push-store";

type AuthorizedFetch = <T>(path: string, init?: RequestInit) => Promise<T>;

export type PushRegistrationState =
  | { status: "idle" }
  | { status: "registering" }
  | { status: "registered"; token: string }
  | { status: "unsupported"; reason: string }
  | { status: "blocked"; reason: string }
  | { status: "error"; reason: string };

let notificationsRuntimeConfigured = false;

function configureNotificationRuntime() {
  if (notificationsRuntimeConfigured) return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  notificationsRuntimeConfigured = true;
}

async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync("default", {
    name: "default",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: "#C8F542",
  });
}

function resolveProjectId() {
  const fromExpoConfig =
    Constants.expoConfig?.extra &&
    typeof Constants.expoConfig.extra === "object" &&
    "eas" in Constants.expoConfig.extra &&
    typeof (Constants.expoConfig.extra as { eas?: unknown }).eas === "object"
      ? (
          (Constants.expoConfig.extra as { eas?: { projectId?: string } }).eas
            ?.projectId
        )
      : undefined;

  const fromEasConfig = Constants.easConfig?.projectId;
  const fromEnv = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

  return fromEasConfig || fromExpoConfig || fromEnv || undefined;
}

async function resolveExpoPushToken() {
  if (!Device.isDevice) {
    return {
      token: null,
      state: {
        status: "unsupported",
        reason: "Push notifications require a physical device.",
      } satisfies PushRegistrationState,
    };
  }

  await ensureAndroidChannel();

  const permission = await Notifications.getPermissionsAsync();
  let finalStatus = permission.status;

  if (finalStatus !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== "granted") {
    return {
      token: null,
      state: {
        status: "blocked",
        reason: "Push permission is not granted on this device.",
      } satisfies PushRegistrationState,
    };
  }

  try {
    const projectId = resolveProjectId();
    const tokenResponse = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    return {
      token: tokenResponse.data,
      state: {
        status: "registered",
        token: tokenResponse.data,
      } satisfies PushRegistrationState,
    };
  } catch (error) {
    return {
      token: null,
      state: {
        status: "error",
        reason:
          error instanceof Error
            ? error.message
            : "Unable to obtain Expo push token.",
      } satisfies PushRegistrationState,
    };
  }
}

export async function registerMobilePushSubscription(
  authorizedFetch: AuthorizedFetch
): Promise<PushRegistrationState> {
  configureNotificationRuntime();

  const { token, state } = await resolveExpoPushToken();
  if (!token) {
    await clearExpoPushToken();
    return state;
  }

  try {
    const device = await resolveMobileDeviceContext();
    await authorizedFetch<{ message: string }>("/api/users/me/push-subscriptions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "expo",
        expoPushToken: token,
        deviceId: device.deviceId,
        userAgent: `${MOBILE_APP_NAME} (${Platform.OS})`,
      }),
    });

    await saveExpoPushToken(token);
    return { status: "registered", token };
  } catch (error) {
    return {
      status: "error",
      reason:
        error instanceof Error
          ? error.message
          : "Failed to save push subscription.",
    };
  }
}

export async function unregisterMobilePushSubscription(accessToken: string) {
  const expoPushToken = await loadExpoPushToken();
  if (!expoPushToken) return;

  try {
    await fetch(`${API_BASE_URL}/api/users/me/push-subscriptions`, {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        provider: "expo",
        expoPushToken,
      }),
    });
  } finally {
    await clearExpoPushToken();
  }
}

