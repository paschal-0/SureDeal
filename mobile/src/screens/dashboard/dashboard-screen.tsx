import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { listEscrows } from "../../lib/api/escrows";
import { listNotifications } from "../../lib/api/notifications";
import { listTransactions } from "../../lib/api/transactions";
import { koboToCurrency } from "../../lib/format";
import type { EscrowRecord } from "../../types/domain";

interface DashboardScreenProps {
  authorizedFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onOpenEscrow: (escrowId: string) => void;
  onOpenTransactions: () => void;
  onOpenNotifications: () => void;
}

export function DashboardScreen({
  authorizedFetch,
  onOpenEscrow,
  onOpenTransactions,
  onOpenNotifications,
}: DashboardScreenProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [escrows, setEscrows] = useState<EscrowRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalInflow, setTotalInflow] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [escrowData, notificationData, transactionData] = await Promise.all([
        listEscrows(authorizedFetch, { limit: 6 }),
        listNotifications(authorizedFetch, { limit: 1 }),
        listTransactions(authorizedFetch, { limit: 30 }),
      ]);

      setEscrows(escrowData.escrows);
      setUnreadCount(notificationData.unreadCount);
      setTotalInflow(
        transactionData.transactions
          .filter((entry) => entry.type === "FUNDING" && entry.status === "COMPLETED")
          .reduce((sum, entry) => sum + Number.parseFloat(entry.amount || "0"), 0)
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeCount = useMemo(
    () =>
      escrows.filter((entry) =>
        ["AWAITING_PAYMENT", "FUNDED", "DELIVERED", "DISPUTED"].includes(entry.status)
      ).length,
    [escrows]
  );

  return (
    <View style={styles.container}>
      <View style={styles.metricsRow}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Active Deals</Text>
          <Text style={styles.metricValue}>{activeCount}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Unread Alerts</Text>
          <Text style={styles.metricValue}>{unreadCount}</Text>
        </View>
      </View>

      <View style={styles.metricCardWide}>
        <Text style={styles.metricLabel}>Total Funded Volume</Text>
        <Text style={styles.metricValueBig}>{koboToCurrency(totalInflow, "NGN")}</Text>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent Escrows</Text>
        <View style={styles.headerActions}>
          <Pressable style={styles.refreshButton} onPress={onOpenTransactions}>
            <Text style={styles.refreshButtonText}>Transactions</Text>
          </Pressable>
          <Pressable style={styles.refreshButton} onPress={onOpenNotifications}>
            <Text style={styles.refreshButtonText}>Notifications</Text>
          </Pressable>
          <Pressable style={styles.refreshButton} onPress={() => void load()}>
            <Text style={styles.refreshButtonText}>Refresh</Text>
          </Pressable>
        </View>
      </View>

      {loading ? <ActivityIndicator color="#4f6600" /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {escrows.slice(0, 4).map((escrow) => (
        <Pressable
          key={escrow.id}
          style={styles.listCard}
          onPress={() => onOpenEscrow(escrow.id)}
        >
          <Text style={styles.listTitle} numberOfLines={1}>
            {escrow.title}
          </Text>
          <Text style={styles.listSub}>
            {koboToCurrency(escrow.amount, escrow.currency)} • {escrow.status}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  metricsRow: { flexDirection: "row", gap: 10 },
  metricCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 4,
  },
  metricCardWide: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#f2f4ed",
    padding: 14,
    gap: 6,
  },
  metricLabel: {
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: "#747963",
    fontWeight: "700",
  },
  metricValue: { fontSize: 24, color: "#191c18", fontWeight: "800" },
  metricValueBig: { fontSize: 20, color: "#3b4d00", fontWeight: "800" },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: "#191c18" },
  refreshButton: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  refreshButtonText: { fontSize: 12, color: "#3b4d00", fontWeight: "700" },
  listCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 4,
  },
  listTitle: { fontSize: 15, fontWeight: "700", color: "#191c18" },
  listSub: { fontSize: 12, color: "#556152" },
  error: { fontSize: 12, color: "#ba1a1a" },
});
