import * as SecureStore from "expo-secure-store";

const PUSH_TOKEN_KEY = "suredeal.mobile.push.expo-token";

let fallbackPushToken: string | null = null;

async function canUseSecureStore() {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function saveExpoPushToken(token: string) {
  if (!token.trim()) return;

  if (await canUseSecureStore()) {
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token.trim());
    return;
  }

  fallbackPushToken = token.trim();
}

export async function loadExpoPushToken() {
  if (await canUseSecureStore()) {
    return SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  }

  return fallbackPushToken;
}

export async function clearExpoPushToken() {
  if (await canUseSecureStore()) {
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  }

  fallbackPushToken = null;
}

