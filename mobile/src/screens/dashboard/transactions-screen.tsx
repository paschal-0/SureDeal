import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Sharing from "expo-sharing";
import { downloadTransactionReceiptToLocal } from "../../lib/api/documents";
import { listTransactions } from "../../lib/api/transactions";
import { koboToCurrency, prettyDate } from "../../lib/format";
import type { AuthorizedFetch } from "../../lib/api/escrows";
import type { TransactionRecord } from "../../types/domain";

interface TransactionsScreenProps {
  authorizedFetch: AuthorizedFetch;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
  onBack: () => void;
  onOpenEscrow: (escrowId: string) => void;
}

export function TransactionsScreen({
  authorizedFetch,
  accessToken,
  refreshAccessToken,
  onBack,
  onOpenEscrow,
}: TransactionsScreenProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [items, setItems] = useState<TransactionRecord[]>([]);
  const [selected, setSelected] = useState<TransactionRecord | null>(null);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listTransactions(authorizedFetch, { limit: 50 });
      setItems(data.transactions);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load transactions.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadReceipt = useCallback(
    async (transactionId: string) => {
      setDownloadingReceiptId(transactionId);
      setError(null);
      setSuccess(null);
      try {
        const downloaded = await downloadTransactionReceiptToLocal({
          transactionId,
          accessToken,
          refreshAccessToken,
        });

        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(downloaded.fileUri, {
            dialogTitle: "Payment receipt",
            mimeType: "application/pdf",
            UTI: "com.adobe.pdf",
          });
        }

        setSuccess(`Receipt saved to ${downloaded.fileUri}`);
      } catch (downloadError) {
        setError(
          downloadError instanceof Error
            ? downloadError.message
            : "Failed to download receipt."
        );
      } finally {
        setDownloadingReceiptId(null);
      }
    },
    [accessToken, refreshAccessToken]
  );

  if (selected) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable style={styles.backButton} onPress={() => setSelected(null)}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
        <View style={styles.card}>
          <Text style={styles.heading}>Transaction Detail</Text>
          <Text style={styles.meta}>Reference: {selected.reference}</Text>
          <Text style={styles.meta}>Type: {selected.type}</Text>
          <Text style={styles.meta}>Status: {selected.status}</Text>
          <Text style={styles.meta}>
            Amount: {koboToCurrency(selected.amount, selected.currency)}
          </Text>
          <Text style={styles.meta}>Created: {prettyDate(selected.createdAt)}</Text>
          <Text style={styles.meta}>Updated: {prettyDate(selected.updatedAt)}</Text>
          <Text style={styles.meta}>Description: {selected.description ?? "Not provided"}</Text>
          <Text style={styles.meta}>
            Actor: {selected.user?.name ?? selected.user?.email ?? selected.userId}
          </Text>

          <Pressable
            style={styles.secondaryButton}
            onPress={() => void downloadReceipt(selected.id)}
            disabled={downloadingReceiptId === selected.id}
          >
            <Text style={styles.secondaryButtonText}>
              {downloadingReceiptId === selected.id
                ? "Downloading receipt..."
                : "Download Payment Receipt"}
            </Text>
          </Pressable>

          {selected.escrow?.id ? (
            <Pressable
              style={styles.primaryButton}
              onPress={() => onOpenEscrow(selected.escrow?.id as string)}
            >
              <Text style={styles.primaryButtonText}>Open Escrow</Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerRow}>
        <Pressable style={styles.backButton} onPress={onBack}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
        <Pressable style={styles.refreshButton} onPress={() => void load()}>
          <Text style={styles.refreshButtonText}>Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.heading}>Transactions</Text>

      {loading ? <ActivityIndicator color="#4f6600" /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {!loading && items.length === 0 ? (
        <Text style={styles.meta}>No transactions recorded yet.</Text>
      ) : null}

      {items.map((entry) => (
        <Pressable key={entry.id} style={styles.card} onPress={() => setSelected(entry)}>
          <Text style={styles.title}>{entry.type}</Text>
          <Text style={styles.meta}>{koboToCurrency(entry.amount, entry.currency)}</Text>
          <Text style={styles.meta}>
            {entry.status} | {prettyDate(entry.createdAt)}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10, paddingBottom: 24 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  backButton: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
    alignSelf: "flex-start",
  },
  backButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 12 },
  refreshButton: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  refreshButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 12 },
  heading: { fontSize: 18, fontWeight: "800", color: "#191c18" },
  title: { fontSize: 15, fontWeight: "700", color: "#191c18" },
  meta: { fontSize: 12, color: "#556152" },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 5,
  },
  primaryButton: {
    marginTop: 6,
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 13 },
  secondaryButton: {
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 13 },
  error: { fontSize: 12, color: "#ba1a1a" },
  success: { fontSize: 12, color: "#006e2d" },
});
