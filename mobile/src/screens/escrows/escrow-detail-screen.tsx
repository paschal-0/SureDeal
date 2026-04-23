import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import {
  confirmDelivery,
  downloadEscrowEvidenceToLocal,
  downloadEscrowInvoiceToLocal,
  fundEscrow,
  getEscrowDetail,
  listEscrowEvidence,
  markDelivered,
  openDispute,
  uploadEscrowEvidence,
} from "../../lib/api/escrows";
import { koboToCurrency, prettyDate } from "../../lib/format";
import type {
  EscrowDetailResponse,
  EscrowEvidenceRecord,
} from "../../types/domain";

interface EscrowDetailScreenProps {
  escrowId: string;
  currentUserId: string;
  authorizedFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
  onBack: () => void;
  onOpenDisputeThread: (disputeId: string) => void;
}

const EVIDENCE_TYPES = [
  "DELIVERY_PROOF",
  "PACKAGING_CONDITION",
  "ITEM_PHOTO",
  "TRACKING_INFO",
  "SUPPORTING_MEDIA",
] as const;

const CAPTURE_STAGES = ["PRE_SHIPMENT", "HANDOFF", "POST_DELIVERY"] as const;

export function EscrowDetailScreen({
  escrowId,
  currentUserId,
  authorizedFetch,
  accessToken,
  refreshAccessToken,
  onBack,
  onOpenDisputeThread,
}: EscrowDetailScreenProps) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [openingEvidenceId, setOpeningEvidenceId] = useState<string | null>(null);
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [disputeDescription, setDisputeDescription] = useState("");
  const [evidenceDescription, setEvidenceDescription] = useState("");
  const [evidenceType, setEvidenceType] =
    useState<(typeof EVIDENCE_TYPES)[number]>("DELIVERY_PROOF");
  const [captureStage, setCaptureStage] =
    useState<(typeof CAPTURE_STAGES)[number]>("PRE_SHIPMENT");
  const [detail, setDetail] = useState<EscrowDetailResponse | null>(null);
  const [stageEvidence, setStageEvidence] = useState<EscrowEvidenceRecord[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [escrowData, evidenceData] = await Promise.all([
        getEscrowDetail(authorizedFetch, escrowId),
        listEscrowEvidence(authorizedFetch, escrowId),
      ]);
      setDetail(escrowData);
      setStageEvidence(evidenceData.evidence);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load escrow detail.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch, escrowId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = useCallback(
    async (runner: () => Promise<unknown>, successMessage: string) => {
      setSubmitting(true);
      setError(null);
      setSuccess(null);
      try {
        await runner();
        setSuccess(successMessage);
        await load();
      } catch (actionError) {
        setError(actionError instanceof Error ? actionError.message : "Action failed.");
      } finally {
        setSubmitting(false);
      }
    },
    [load]
  );

  const openEvidence = useCallback(
    async (item: EscrowEvidenceRecord) => {
      setOpeningEvidenceId(item.id);
      setError(null);
      setSuccess(null);
      try {
        const downloaded = await downloadEscrowEvidenceToLocal({
          escrowId,
          evidenceId: item.id,
          fileName: item.fileName || `evidence-${item.id}.bin`,
          accessToken,
          refreshAccessToken,
        });
        const canShare = await Sharing.isAvailableAsync();
        if (!canShare) {
          setSuccess(`Saved to ${downloaded.fileUri}`);
          return;
        }
        await Sharing.shareAsync(downloaded.fileUri, {
          dialogTitle: item.fileName || "Escrow evidence",
        });
      } catch (openError) {
        setError(openError instanceof Error ? openError.message : "Failed to open evidence.");
      } finally {
        setOpeningEvidenceId(null);
      }
    },
    [accessToken, escrowId, refreshAccessToken]
  );

  const chooseAndUploadEvidence = useCallback(async () => {
    setUploadingEvidence(true);
    setError(null);
    setSuccess(null);

    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["image/*", "video/*", "application/pdf", "text/plain"],
      });

      if (picked.canceled || picked.assets.length === 0) {
        return;
      }

      const asset = picked.assets[0];
      const fileName = asset.name || `evidence-${Date.now()}`;

      await uploadEscrowEvidence(authorizedFetch, escrowId, {
        file: {
          uri: asset.uri,
          name: fileName,
          type: asset.mimeType || "application/octet-stream",
        },
        evidenceType,
        captureStage,
        description: evidenceDescription.trim() || undefined,
        capturedAtIso: new Date().toISOString(),
      });

      setEvidenceDescription("");
      setSuccess(`Uploaded ${fileName}`);
      await load();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Evidence upload failed.");
    } finally {
      setUploadingEvidence(false);
    }
  }, [
    authorizedFetch,
    captureStage,
    escrowId,
    evidenceDescription,
    evidenceType,
    load,
  ]);

  const downloadInvoice = useCallback(async () => {
    setDownloadingInvoice(true);
    setError(null);
    setSuccess(null);
    try {
      const downloaded = await downloadEscrowInvoiceToLocal({
        escrowId,
        fileName: `escrow-${escrowId}-summary.pdf`,
        accessToken,
        refreshAccessToken,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        setSuccess(`Saved invoice to ${downloaded.fileUri}`);
        return;
      }

      await Sharing.shareAsync(downloaded.fileUri, {
        dialogTitle: "Escrow Summary",
        mimeType: "application/pdf",
      });
    } catch (downloadError) {
      setError(
        downloadError instanceof Error ? downloadError.message : "Failed to download summary."
      );
    } finally {
      setDownloadingInvoice(false);
    }
  }, [accessToken, escrowId, refreshAccessToken]);

  if (loading) {
    return <ActivityIndicator color="#4f6600" style={{ marginTop: 24 }} />;
  }

  if (!detail) {
    return <Text style={styles.error}>{error ?? "Escrow unavailable."}</Text>;
  }

  const { escrow } = detail;
  const isBuyer = escrow.buyerId === currentUserId;
  const isSeller = escrow.sellerId === currentUserId;
  const canFund = isBuyer && escrow.status === "AWAITING_PAYMENT";
  const canMarkDelivered = isSeller && escrow.status === "FUNDED";
  const canConfirm = isBuyer && escrow.status === "DELIVERED";
  const canDispute = (isBuyer || isSeller) && ["FUNDED", "DELIVERED"].includes(escrow.status);
  const canUploadEvidence = isBuyer || isSeller;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable style={styles.backButton} onPress={onBack}>
        <Text style={styles.backButtonText}>Back</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.title}>{escrow.title}</Text>
        <Text style={styles.meta}>
          {koboToCurrency(escrow.amount, escrow.currency)} | {escrow.status}
        </Text>
        <Text style={styles.meta}>Buyer: {escrow.buyer.name ?? escrow.buyer.email}</Text>
        <Text style={styles.meta}>Seller: {escrow.seller.name ?? escrow.seller.email}</Text>
        <Text style={styles.meta}>Updated: {prettyDate(escrow.updatedAt)}</Text>
        <Pressable
          style={[styles.secondaryButton, downloadingInvoice ? styles.disabledButton : null]}
          disabled={downloadingInvoice}
          onPress={() => void downloadInvoice()}
        >
          <Text style={styles.secondaryButtonText}>
            {downloadingInvoice ? "Preparing..." : "Download Escrow Summary"}
          </Text>
        </Pressable>
      </View>

      {(canFund || canMarkDelivered || canConfirm) && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Primary Actions</Text>
          {canFund && (
            <Pressable
              style={styles.primaryButton}
              onPress={() =>
                void runAction(async () => {
                  const response = await fundEscrow(authorizedFetch, escrow.id);
                  if (response.paymentUrl) {
                    await Linking.openURL(response.paymentUrl);
                  }
                }, "Funding initialized. Payment gateway opened.")
              }
              disabled={submitting}
            >
              <Text style={styles.primaryButtonText}>Fund Escrow</Text>
            </Pressable>
          )}
          {canMarkDelivered && (
            <Pressable
              style={styles.primaryButton}
              onPress={() =>
                void runAction(
                  () => markDelivered(authorizedFetch, escrow.id),
                  "Escrow marked as delivered."
                )
              }
              disabled={submitting}
            >
              <Text style={styles.primaryButtonText}>Mark Delivered</Text>
            </Pressable>
          )}
          {canConfirm && (
            <Pressable
              style={styles.primaryButton}
              onPress={() =>
                void runAction(
                  () => confirmDelivery(authorizedFetch, escrow.id),
                  "Delivery confirmed."
                )
              }
              disabled={submitting}
            >
              <Text style={styles.primaryButtonText}>Confirm Delivery</Text>
            </Pressable>
          )}
        </View>
      )}

      {canDispute && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Open Dispute</Text>
          <TextInput
            style={styles.input}
            placeholder="Describe the issue"
            value={disputeDescription}
            onChangeText={setDisputeDescription}
            multiline
          />
          <Pressable
            style={styles.secondaryButton}
            onPress={() => {
              void (async () => {
                setSubmitting(true);
                setError(null);
                setSuccess(null);
                try {
                  const response = await openDispute(authorizedFetch, escrow.id, {
                    reason: "OTHER",
                    description:
                      disputeDescription.trim() || "Issue reported from mobile workflow.",
                  });
                  setSuccess("Dispute opened successfully.");
                  await load();
                  if (response.dispute?.id) {
                    onOpenDisputeThread(response.dispute.id);
                  }
                } catch (actionError) {
                  setError(actionError instanceof Error ? actionError.message : "Action failed.");
                } finally {
                  setSubmitting(false);
                }
              })();
            }}
            disabled={submitting}
          >
            <Text style={styles.secondaryButtonText}>Submit Dispute</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Stage Evidence</Text>
        {canUploadEvidence ? (
          <>
            <Text style={styles.meta}>Capture stage</Text>
            <View style={styles.chipRow}>
              {CAPTURE_STAGES.map((item) => (
                <Pressable
                  key={item}
                  style={[styles.chip, captureStage === item ? styles.chipActive : null]}
                  onPress={() => setCaptureStage(item)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      captureStage === item ? styles.chipTextActive : null,
                    ]}
                  >
                    {item.replaceAll("_", " ")}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.meta}>Evidence type</Text>
            <View style={styles.chipRow}>
              {EVIDENCE_TYPES.map((item) => (
                <Pressable
                  key={item}
                  style={[styles.chip, evidenceType === item ? styles.chipActive : null]}
                  onPress={() => setEvidenceType(item)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      evidenceType === item ? styles.chipTextActive : null,
                    ]}
                  >
                    {item.replaceAll("_", " ")}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.input}
              placeholder="Optional evidence note"
              value={evidenceDescription}
              onChangeText={setEvidenceDescription}
              multiline
            />

            <Pressable
              style={[styles.secondaryButton, uploadingEvidence ? styles.disabledButton : null]}
              disabled={uploadingEvidence}
              onPress={() => void chooseAndUploadEvidence()}
            >
              <Text style={styles.secondaryButtonText}>
                {uploadingEvidence ? "Uploading..." : "Upload Evidence File"}
              </Text>
            </Pressable>
          </>
        ) : null}

        {stageEvidence.length === 0 ? (
          <Text style={styles.meta}>No stage evidence uploaded yet.</Text>
        ) : (
          stageEvidence.map((item) => (
            <Pressable
              key={item.id}
              style={styles.evidenceRow}
              onPress={() => void openEvidence(item)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.evidenceTitle} numberOfLines={1}>
                  {item.fileName}
                </Text>
                <Text style={styles.meta}>
                  {item.captureStage.replaceAll("_", " ")} | {item.evidenceType || "SUPPORTING"}
                </Text>
                <Text style={styles.meta}>Uploaded: {prettyDate(item.createdAt)}</Text>
              </View>
              <Text style={styles.evidenceOpen}>
                {openingEvidenceId === item.id ? "Opening..." : "Open"}
              </Text>
            </Pressable>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Recent Transactions</Text>
        {escrow.transactions.length === 0 ? (
          <Text style={styles.meta}>No transactions recorded yet.</Text>
        ) : (
          escrow.transactions.slice(0, 5).map((entry) => (
            <Text key={entry.id} style={styles.meta}>
              {entry.type} | {entry.status} | {koboToCurrency(entry.amount, entry.currency)}
            </Text>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Disputes</Text>
        {escrow.disputes.length === 0 ? (
          <Text style={styles.meta}>No disputes yet.</Text>
        ) : (
          escrow.disputes.map((dispute) => (
            <Pressable
              key={dispute.id}
              style={styles.disputeRow}
              onPress={() => onOpenDisputeThread(dispute.id)}
            >
              <Text style={styles.meta}>
                {dispute.reason} | {dispute.status} | {prettyDate(dispute.createdAt)}
              </Text>
              <Text style={styles.disputeLink}>Open Thread</Text>
            </Pressable>
          ))
        )}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 24 },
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
  title: { fontSize: 18, fontWeight: "800", color: "#191c18" },
  sectionTitle: {
    fontSize: 13,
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
    minHeight: 72,
    padding: 10,
    textAlignVertical: "top",
    backgroundColor: "#f8faf3",
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { backgroundColor: "#c8f542", borderColor: "#c8f542" },
  chipText: { fontSize: 11, color: "#556152", fontWeight: "700" },
  chipTextActive: { color: "#3b4d00" },
  primaryButton: {
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 14 },
  secondaryButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 13 },
  disabledButton: { opacity: 0.5 },
  evidenceRow: {
    borderWidth: 1,
    borderColor: "#e1e3dd",
    borderRadius: 10,
    padding: 10,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  evidenceTitle: { fontSize: 13, color: "#191c18", fontWeight: "700" },
  evidenceOpen: { fontSize: 12, color: "#3b4d00", fontWeight: "700" },
  disputeRow: {
    borderWidth: 1,
    borderColor: "#e1e3dd",
    borderRadius: 8,
    padding: 8,
    gap: 4,
  },
  disputeLink: { color: "#3b4d00", fontSize: 12, fontWeight: "700" },
  error: { color: "#ba1a1a", fontSize: 12 },
  success: { color: "#006e2d", fontSize: 12 },
});

