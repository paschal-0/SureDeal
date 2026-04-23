import { Platform } from "react-native";
import { getOrCreateDeviceId } from "./storage/session-store";

export async function resolveMobileDeviceContext() {
  const deviceId = await getOrCreateDeviceId();
  const deviceName = `${Platform.OS}-${String(Platform.Version ?? "unknown")}`;

  return {
    deviceId,
    deviceName,
  };
}

