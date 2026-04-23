import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import {
  getDisputeThread,
  markDisputeThreadRead,
  postDisputeMessage,
  downloadDisputeAttachmentToLocal,
  uploadDisputeAttachment,
} from "../../lib/api/disputes";
import { downloadDisputeReportToLocal } from "../../lib/api/documents";
import { prettyDate } from "../../lib/format";
import type { AuthorizedFetch } from "../../lib/api/escrows";
import type { DisputeThreadAttachment, DisputeThreadResponse } from "../../types/domain";
import * as Sharing from "expo-sharing";

interface DisputeThreadScreenProps {
  disputeId: string;
  currentUserId: string;
  authorizedFetch: AuthorizedFetch;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
  onBack: () => void;
}

export function DisputeThreadScreen({
  disputeId,
  currentUserId,
  authorizedFetch,
  accessToken,
  refreshAccessToken,
  onBack,
}: DisputeThreadScreenProps) {
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(null);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [thread, setThread] = useState<DisputeThreadResponse | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<DisputeThreadAttachment[]>([]);

  const canSend = useMemo(
    () =>
      !sending &&
      !uploading &&
      Boolean(thread?.dispute.canPost) &&
      (message.trim().length >= 2 || pendingAttachments.length > 0),
    [message, pendingAttachments.length, sending, thread?.dispute.canPost, uploading]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDisputeThread(authorizedFetch, disputeId);
      setThread(data);
      await markDisputeThreadRead(authorizedFetch, disputeId);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load dispute thread.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch, disputeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addAttachment = useCallback(async () => {
    setUploading(true);
    setError(null);
    setSuccess(null);

    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["image/*", "video/*", "application/pdf", "text/plain"],
      });

      if (picked.canceled || picked.assets.length === 0) {
        setUploading(false);
        return;
      }

      const asset = picked.assets[0];
      const uploaded = await uploadDisputeAttachment(authorizedFetch, disputeId, {
        uri: asset.uri,
        name: asset.name || `attachment-${Date.now()}`,
        type: asset.mimeType || "application/octet-stream",
      });

      setPendingAttachments((current) => [...current, uploaded.attachment]);
      setSuccess(`Attached ${uploaded.attachment.fileName}`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Attachment upload failed.");
    } finally {
      setUploading(false);
    }
  }, [authorizedFetch, disputeId]);

  const removePendingAttachment = useCallback((attachmentId: string) => {
    setPendingAttachments((current) => current.filter((entry) => entry.id !== attachmentId));
  }, []);

  const openAttachment = useCallback(
    async (attachment: Pick<DisputeThreadAttachment, "id" | "fileName" | "downloadUrl">) => {
      setOpeningAttachmentId(attachment.id);
      setError(null);
      setSuccess(null);
      try {
        const downloaded = await downloadDisputeAttachmentToLocal({
          downloadUrl: attachment.downloadUrl,
          fileName: attachment.fileName,
          accessToken,
          refreshAccessToken,
        });

        const available = await Sharing.isAvailableAsync();
        if (!available) {
          setSuccess(`Saved to ${downloaded.fileUri}`);
          return;
        }

        await Sharing.shareAsync(downloaded.fileUri, {
          dialogTitle: attachment.fileName,
          mimeType: "application/octet-stream",
          UTI: "public.data",
        });
        setSuccess(`Opened ${attachment.fileName}`);
      } catch (openError) {
        setError(openError instanceof Error ? openError.message : "Failed to open attachment.");
      } finally {
        setOpeningAttachmentId(null);
      }
    },
    [accessToken, refreshAccessToken]
  );

  const send = useCallback(async () => {
    if (!canSend) return;

    setSending(true);
    setError(null);
    setSuccess(null);
    try {
      await postDisputeMessage(authorizedFetch, disputeId, {
        message: message.trim().length > 0 ? message.trim() : "Attachment(s) uploaded.",
        attachmentIds: pendingAttachments.map((item) => item.id),
      });
      setMessage("");
      setPendingAttachments([]);
      setSuccess("Message sent.");
      await load();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }, [authorizedFetch, canSend, disputeId, load, message, pendingAttachments]);

  const downloadReport = useCallback(async () => {
    setDownloadingReport(true);
    setError(null);
    setSuccess(null);
    try {
      const downloaded = await downloadDisputeReportToLocal({
        disputeId,
        accessToken,
        refreshAccessToken,
      });
      const available = await Sharing.isAvailableAsync();
      if (available) {
        await Sharing.shareAsync(downloaded.fileUri, {
          dialogTitle: "Dispute report",
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
        });
      }
      setSuccess(`Report saved to ${downloaded.fileUri}`);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Failed to download report.");
    } finally {
      setDownloadingReport(false);
    }
  }, [accessToken, disputeId, refreshAccessToken]);

  if (loading) {
    return <ActivityIndicator color="#4f6600" style={{ marginTop: 24 }} />;
  }

  if (!thread) {
    return (
      <View style={styles.emptyState}>
        <Text style={styles.error}>{error ?? "Dispute thread unavailable."}</Text>
        <Pressable style={styles.secondaryButton} onPress={onBack}>
          <Text style={styles.secondaryButtonText}>Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable style={styles.backButton} onPress={onBack}>
        <Text style={styles.backButtonText}>Back</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.heading}>Dispute Thread</Text>
        <Text style={styles.meta}>Escrow: {thread.dispute.escrowTitle}</Text>
        <Text style={styles.meta}>
          Status: {thread.dispute.status} | Unread: {thread.unreadCount}
        </Text>
        <Pressable
          style={[styles.secondaryButton, downloadingReport ? styles.disabledButton : null]}
          onPress={() => void downloadReport()}
          disabled={downloadingReport}
        >
          <Text style={styles.secondaryButtonText}>
            {downloadingReport ? "Downloading report..." : "Download Dispute Report"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Participants</Text>
        {thread.participants.map((participant) => (
          <Text key={participant.userId} style={styles.meta}>
            {participant.role}: {participant.name ?? participant.email ?? participant.userId} (
            {participant.isOnline ? "online" : "offline"})
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>New Message</Text>
        <TextInput
          style={styles.input}
          value={message}
          onChangeText={setMessage}
          placeholder={
            thread.dispute.canPost
              ? "Write your message..."
              : "Dispute is read-only until an admin reopens it."
          }
          editable={thread.dispute.canPost && !sending}
          multiline
        />
        {pendingAttachments.length > 0 ? (
          <View style={styles.pendingList}>
            {pendingAttachments.map((attachment) => (
              <View key={attachment.id} style={styles.pendingItem}>
                <Text style={styles.pendingText} numberOfLines={1}>
                  {attachment.fileName}
                </Text>
                <View style={styles.pendingActions}>
                  <Pressable onPress={() => void openAttachment(attachment)}>
                    <Text style={styles.pendingOpen}>
                      {openingAttachmentId === attachment.id ? "Opening..." : "Open"}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => removePendingAttachment(attachment.id)}>
                    <Text style={styles.pendingRemove}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.secondaryButton, uploading ? styles.disabledButton : null]}
            onPress={() => void addAttachment()}
            disabled={uploading || !thread.dispute.canPost}
          >
            <Text style={styles.secondaryButtonText}>
              {uploading ? "Uploading..." : "Upload Evidence"}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.primaryButton, !canSend ? styles.disabledButton : null]}
            onPress={() => void send()}
            disabled={!canSend}
          >
            <Text style={styles.primaryButtonText}>{sending ? "Sending..." : "Send"}</Text>
          </Pressable>
        </View>
        {!thread.dispute.canPost ? (
          <Text style={styles.error}>
            Thread is read-only after resolution. Admin must reopen to allow posting.
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Messages</Text>
          <Pressable style={styles.refreshButton} onPress={() => void load()}>
            <Text style={styles.refreshButtonText}>Refresh</Text>
          </Pressable>
        </View>
        {thread.messages.length === 0 ? (
          <Text style={styles.meta}>No messages yet.</Text>
        ) : (
          thread.messages.map((entry) => {
            const mine = entry.author.id === currentUserId;
            return (
              <View
                key={entry.id}
                style={[styles.messageBubble, mine ? styles.myMessageBubble : null]}
              >
                <Text style={styles.messageAuthor}>
                  {entry.author.name ?? entry.author.email} ({entry.authorRole})
                </Text>
                <Text style={styles.messageText}>{entry.message}</Text>
                {entry.attachments.map((attachment) => (
                  <View key={attachment.id} style={styles.attachmentRow}>
                    <Text style={styles.attachmentText}>
                      Attachment: {attachment.fileName} [{attachment.moderationStatus}]
                    </Text>
                    <Pressable onPress={() => void openAttachment(attachment)}>
                      <Text style={styles.attachmentOpen}>
                        {openingAttachmentId === attachment.id ? "Opening..." : "Open"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
                <Text style={styles.messageTime}>{prettyDate(entry.createdAt)}</Text>
              </View>
            );
          })
        )}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 24 },
  emptyState: { gap: 12, paddingTop: 20 },
  backButton: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  backButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 12 },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 8,
  },
  heading: { fontSize: 18, fontWeight: "800", color: "#191c18" },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    color: "#747963",
    fontWeight: "700",
  },
  meta: { fontSize: 12, color: "#556152" },
  input: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 10,
    minHeight: 84,
    padding: 10,
    textAlignVertical: "top",
    backgroundColor: "#f8faf3",
  },
  pendingList: { gap: 6 },
  pendingItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e1e3dd",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pendingText: { color: "#556152", fontSize: 12, flex: 1, marginRight: 10 },
  pendingActions: { flexDirection: "row", gap: 10, alignItems: "center" },
  pendingOpen: { color: "#3b4d00", fontSize: 12, fontWeight: "700" },
  pendingRemove: { color: "#ba1a1a", fontSize: 12, fontWeight: "700" },
  actionsRow: { flexDirection: "row", gap: 8 },
  primaryButton: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontSize: 13, fontWeight: "800" },
  secondaryButton: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#3b4d00", fontSize: 12, fontWeight: "700" },
  disabledButton: { opacity: 0.5 },
  refreshButton: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#fff",
  },
  refreshButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 11 },
  messageBubble: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#f8faf3",
    padding: 10,
    gap: 4,
  },
  myMessageBubble: {
    borderColor: "#c8f542",
    backgroundColor: "#f5fad7",
  },
  messageAuthor: { fontSize: 12, fontWeight: "700", color: "#191c18" },
  messageText: { fontSize: 13, color: "#191c18" },
  attachmentRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  attachmentText: { fontSize: 11, color: "#556152", flex: 1 },
  attachmentOpen: { fontSize: 11, color: "#3b4d00", fontWeight: "700" },
  messageTime: { fontSize: 10, color: "#747963" },
  error: { fontSize: 12, color: "#ba1a1a" },
  success: { fontSize: 12, color: "#006e2d" },
});
