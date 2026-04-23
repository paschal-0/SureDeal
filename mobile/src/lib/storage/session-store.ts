import * as SecureStore from "expo-secure-store";
import type { MobileSession } from "../../types/auth";

const SESSION_KEY = "suredeal.mobile.session.v1";
const DEVICE_ID_KEY = "suredeal.mobile.device.id.v1";

const fallbackStore = new Map<string, string>();
let memorySession: MobileSession | null = null;

function randomId(prefix: string) {
  const seed = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
  return `${prefix}-${seed}`;
}

async function setSecureItem(key: string, value: string) {
  try {
    await SecureStore.setItemAsync(key, value);
    fallbackStore.set(key, value);
  } catch {
    fallbackStore.set(key, value);
  }
}

async function getSecureItem(key: string) {
  try {
    const value = await SecureStore.getItemAsync(key);
    if (value != null) {
      fallbackStore.set(key, value);
      return value;
    }
  } catch {
    // Ignore and fall back to memory storage.
  }

  return fallbackStore.get(key) ?? null;
}

async function deleteSecureItem(key: string) {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore delete failures; clear fallback regardless.
  }

  fallbackStore.delete(key);
}

export async function saveSession(session: MobileSession) {
  memorySession = session;
  await setSecureItem(SESSION_KEY, JSON.stringify(session));
}

export async function loadSession() {
  if (memorySession) return memorySession;

  const raw = await getSecureItem(SESSION_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as MobileSession;
    memorySession = parsed;
    return parsed;
  } catch {
    await deleteSecureItem(SESSION_KEY);
    return null;
  }
}

export async function clearSession() {
  memorySession = null;
  await deleteSecureItem(SESSION_KEY);
}

export async function getOrCreateDeviceId() {
  const existing = await getSecureItem(DEVICE_ID_KEY);
  if (existing) return existing;

  const generated = randomId("sdm-device");
  await setSecureItem(DEVICE_ID_KEY, generated);
  return generated;
}
