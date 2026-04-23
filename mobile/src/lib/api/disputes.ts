import type {
  CreateDisputeMessageResponse,
  DisputeThreadResponse,
  UploadDisputeAttachmentResponse,
} from "../../types/domain";
import type { AuthorizedFetch } from "./escrows";
import { downloadFileToLocal } from "./download";

export async function getDisputeThread(
  authorizedFetch: AuthorizedFetch,
  disputeId: string
) {
  return authorizedFetch<DisputeThreadResponse>(
    `/api/disputes/${encodeURIComponent(disputeId)}/messages`
  );
}

export async function markDisputeThreadRead(
  authorizedFetch: AuthorizedFetch,
  disputeId: string
) {
  return authorizedFetch<{ message: string; unreadCount: number }>(
    `/api/disputes/${encodeURIComponent(disputeId)}/messages/read`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    }
  );
}

export async function postDisputeMessage(
  authorizedFetch: AuthorizedFetch,
  disputeId: string,
  input: { message: string; attachmentIds?: string[] }
) {
  return authorizedFetch<CreateDisputeMessageResponse>(
    `/api/disputes/${encodeURIComponent(disputeId)}/messages`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }
  );
}

export async function uploadDisputeAttachment(
  authorizedFetch: AuthorizedFetch,
  disputeId: string,
  file: { uri: string; name: string; type: string }
) {
  const formData = new FormData();
  formData.append("file", {
    uri: file.uri,
    name: file.name,
    type: file.type,
  } as unknown as Blob);

  return authorizedFetch<UploadDisputeAttachmentResponse>(
    `/api/disputes/${encodeURIComponent(disputeId)}/messages/attachments`,
    {
      method: "POST",
      body: formData,
    }
  );
}

export async function downloadDisputeAttachmentToLocal(params: {
  downloadUrl: string;
  fileName: string;
  accessToken: string | null;
  refreshAccessToken?: () => Promise<string | null>;
}) {
  return downloadFileToLocal(params);
}
