import { API_BASE_URL } from "../../config/env";
import * as FileSystem from "expo-file-system/legacy";

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^\w.\- ]/g, "_");
}

function buildDownloadUrl(pathOrUrl: string) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${API_BASE_URL}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

export interface DownloadToLocalInput {
  downloadUrl: string;
  fileName: string;
  accessToken: string | null;
  refreshAccessToken?: () => Promise<string | null>;
}

export async function downloadFileToLocal(input: DownloadToLocalInput) {
  const safeName = sanitizeFileName(input.fileName || `file-${Date.now()}`);
  const baseDirectory = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
  if (!baseDirectory) {
    throw new Error("Local storage is unavailable on this device.");
  }

  const targetFileUri = `${baseDirectory}suredeal-${Date.now()}-${safeName}`;
  const remoteUrl = buildDownloadUrl(input.downloadUrl);

  const attemptDownload = async (token: string | null) =>
    FileSystem.downloadAsync(remoteUrl, targetFileUri, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });

  let result = await attemptDownload(input.accessToken);
  if (
    result.status === 401 &&
    input.refreshAccessToken &&
    typeof input.refreshAccessToken === "function"
  ) {
    const refreshed = await input.refreshAccessToken();
    if (refreshed) {
      result = await attemptDownload(refreshed);
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw new Error(`File download failed (${result.status}).`);
  }

  return {
    fileUri: result.uri,
    fileName: safeName,
  };
}

