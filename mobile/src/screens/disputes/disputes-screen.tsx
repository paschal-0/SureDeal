import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { getEscrowDetail, listEscrows } from "../../lib/api/escrows";
import { prettyDate } from "../../lib/format";
import type { EscrowRecord } from "../../types/domain";

interface DisputesScreenProps {
  authorizedFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onOpenEscrow: (escrowId: string) => void;
  onOpenDisputeThread: (disputeId: string) => void;
}

export function DisputesScreen({
  authorizedFetch,
  onOpenEscrow,
  onOpenDisputeThread,
}: DisputesScreenProps) {
  const [loading, setLoading] = useState(true);
  const [openingThreadEscrowId, setOpeningThreadEscrowId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disputedEscrows, setDisputedEscrows] = useState<EscrowRecord[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listEscrows(authorizedFetch, {
        status: "DISPUTED",
        limit: 40,
      });
      setDisputedEscrows(data.escrows);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load disputes.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const openLatestThread = useCallback(
    async (escrowId: string) => {
      setOpeningThreadEscrowId(escrowId);
      setError(null);
      try {
        const detail = await getEscrowDetail(authorizedFetch, escrowId);
        const [latest] = [...detail.escrow.disputes].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        if (!latest) {
          setError("No dispute thread found for this escrow.");
          return;
        }
        onOpenDisputeThread(latest.id);
      } catch (threadError) {
        setError(threadError instanceof Error ? threadError.message : "Failed to open thread.");
      } finally {
        setOpeningThreadEscrowId(null);
      }
    },
    [authorizedFetch, onOpenDisputeThread]
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Disputed Escrows</Text>
        <Pressable style={styles.refreshButton} onPress={() => void load()}>
          <Text style={styles.refreshButtonText}>Refresh</Text>
        </Pressable>
      </View>

      {loading ? <ActivityIndicator color="#4f6600" /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && disputedEscrows.length === 0 ? (
        <Text style={styles.empty}>No active disputes for this account.</Text>
      ) : null}

      {disputedEscrows.map((escrow) => (
        <View key={escrow.id} style={styles.card}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {escrow.title}
          </Text>
          <Text style={styles.cardSub}>Escrow Ref: #{escrow.id.slice(-8).toUpperCase()}</Text>
          <Text style={styles.cardSub}>Updated: {prettyDate(escrow.updatedAt)}</Text>
          <View style={styles.actionRow}>
            <Pressable style={styles.secondaryButton} onPress={() => onOpenEscrow(escrow.id)}>
              <Text style={styles.secondaryButtonText}>Open Escrow</Text>
            </Pressable>
            <Pressable
              style={styles.primaryButton}
              onPress={() => void openLatestThread(escrow.id)}
              disabled={openingThreadEscrowId === escrow.id}
            >
              <Text style={styles.primaryButtonText}>
                {openingThreadEscrowId === escrow.id ? "Opening..." : "Open Thread"}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { fontSize: 16, fontWeight: "800", color: "#191c18" },
  refreshButton: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  refreshButtonText: { fontSize: 12, color: "#3b4d00", fontWeight: "700" },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: "#191c18" },
  cardSub: { fontSize: 12, color: "#556152" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  secondaryButton: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 9,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 12 },
  primaryButton: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 9,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 12 },
  empty: { fontSize: 12, color: "#556152" },
  error: { fontSize: 12, color: "#ba1a1a" },
});
