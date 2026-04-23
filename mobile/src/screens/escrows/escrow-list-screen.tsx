import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { listEscrows } from "../../lib/api/escrows";
import { koboToCurrency, prettyDate } from "../../lib/format";
import type { EscrowRecord } from "../../types/domain";
import type { EscrowStatus } from "../../types/enums";

interface EscrowListScreenProps {
  authorizedFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onOpenEscrow: (escrowId: string) => void;
  onCreateEscrow: () => void;
}

const FILTERS: Array<{ label: string; value?: EscrowStatus }> = [
  { label: "All" },
  { label: "Awaiting", value: "AWAITING_PAYMENT" },
  { label: "Funded", value: "FUNDED" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "Disputed", value: "DISPUTED" },
];

export function EscrowListScreen({
  authorizedFetch,
  onOpenEscrow,
  onCreateEscrow,
}: EscrowListScreenProps) {
  const [activeFilter, setActiveFilter] = useState<EscrowStatus | undefined>(undefined);
  const [escrows, setEscrows] = useState<EscrowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listEscrows(authorizedFetch, {
        status: activeFilter,
        limit: 40,
      });
      setEscrows(data.escrows);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load escrows.");
    } finally {
      setLoading(false);
    }
  }, [activeFilter, authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.filterRow}>
          {FILTERS.map((filter) => {
            const selected = activeFilter === filter.value;
            return (
              <Pressable
                key={filter.label}
                style={[styles.filterChip, selected ? styles.filterChipActive : null]}
                onPress={() => setActiveFilter(filter.value)}
              >
                <Text style={[styles.filterChipText, selected ? styles.filterChipTextActive : null]}>
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable style={styles.createButton} onPress={onCreateEscrow}>
          <Text style={styles.createButtonText}>Create</Text>
        </Pressable>
      </View>

      {loading ? <ActivityIndicator color="#4f6600" /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {escrows.map((escrow) => (
        <Pressable
          key={escrow.id}
          style={styles.escrowCard}
          onPress={() => onOpenEscrow(escrow.id)}
        >
          <Text style={styles.title} numberOfLines={1}>
            {escrow.title}
          </Text>
          <Text style={styles.meta}>
            {koboToCurrency(escrow.amount, escrow.currency)} • {escrow.status}
          </Text>
          <Text style={styles.meta}>Updated: {prettyDate(escrow.updatedAt)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, flex: 1 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  filterChipActive: {
    backgroundColor: "#c8f542",
    borderColor: "#c8f542",
  },
  filterChipText: { fontSize: 12, color: "#556152", fontWeight: "700" },
  filterChipTextActive: { color: "#3b4d00" },
  createButton: {
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  createButtonText: { color: "#3b4d00", fontSize: 12, fontWeight: "800" },
  escrowCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 4,
  },
  title: { fontSize: 15, fontWeight: "700", color: "#191c18" },
  meta: { fontSize: 12, color: "#556152" },
  error: { fontSize: 12, color: "#ba1a1a" },
});
