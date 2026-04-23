import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { listNotifications, markNotificationsRead } from "../../lib/api/notifications";
import { prettyDate } from "../../lib/format";
import type { AuthorizedFetch } from "../../lib/api/escrows";
import type { NotificationRecord } from "../../types/domain";

interface NotificationsScreenProps {
  authorizedFetch: AuthorizedFetch;
  onBack: () => void;
  onOpenEscrow: (escrowId: string) => void;
}

function extractEscrowIdFromLink(link?: string | null) {
  if (!link) return null;
  const match = link.match(/\/dashboard\/escrows\/([^/?#]+)/i);
  return match?.[1] ?? null;
}

export function NotificationsScreen({
  authorizedFetch,
  onBack,
  onOpenEscrow,
}: NotificationsScreenProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [selected, setSelected] = useState<NotificationRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listNotifications(authorizedFetch, { limit: 50 });
      setItems(data.notifications);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = useCallback(
    async (item: NotificationRecord) => {
      setSelected(item);
      if (!item.read) {
        try {
          await markNotificationsRead(authorizedFetch, [item.id]);
          await load();
        } catch {
          // Non-blocking for detail view.
        }
      }
    },
    [authorizedFetch, load]
  );

  if (selected) {
    const escrowId = extractEscrowIdFromLink(selected.link);

    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable style={styles.backButton} onPress={() => setSelected(null)}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
        <View style={styles.card}>
          <Text style={styles.heading}>Notification Detail</Text>
          <Text style={styles.meta}>Type: {selected.type}</Text>
          <Text style={styles.meta}>Title: {selected.title}</Text>
          <Text style={styles.meta}>Created: {prettyDate(selected.createdAt)}</Text>
          <Text style={styles.body}>{selected.message}</Text>
          <Text style={styles.meta}>Status: {selected.read ? "Read" : "Unread"}</Text>
          {escrowId ? (
            <Pressable style={styles.primaryButton} onPress={() => onOpenEscrow(escrowId)}>
              <Text style={styles.primaryButtonText}>Open Related Escrow</Text>
            </Pressable>
          ) : null}
        </View>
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
      <Text style={styles.heading}>Notifications</Text>

      {loading ? <ActivityIndicator color="#4f6600" /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && items.length === 0 ? (
        <Text style={styles.meta}>No notifications.</Text>
      ) : null}

      {items.map((item) => (
        <Pressable key={item.id} style={styles.card} onPress={() => void openDetail(item)}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>
            {item.type} | {prettyDate(item.createdAt)}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {item.message}
          </Text>
          {!item.read ? <Text style={styles.unreadBadge}>Unread</Text> : null}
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
  body: { fontSize: 12, color: "#353b33" },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 5,
  },
  unreadBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: "#c8f542",
    color: "#3b4d00",
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: "700",
  },
  primaryButton: {
    marginTop: 6,
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 13 },
  error: { fontSize: 12, color: "#ba1a1a" },
});
