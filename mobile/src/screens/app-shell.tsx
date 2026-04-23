import { useEffect, useMemo, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../context/auth-context";
import type { DeepLinkTarget } from "../lib/deep-links";
import { DashboardScreen } from "./dashboard/dashboard-screen";
import { NotificationsScreen } from "./dashboard/notifications-screen";
import { TransactionsScreen } from "./dashboard/transactions-screen";
import { DisputeThreadScreen } from "./disputes/dispute-thread-screen";
import { DisputesScreen } from "./disputes/disputes-screen";
import { CreateEscrowScreen } from "./escrows/create-escrow-screen";
import { EscrowDetailScreen } from "./escrows/escrow-detail-screen";
import { EscrowListScreen } from "./escrows/escrow-list-screen";
import { ProfileScreen } from "./profile/profile-screen";

type RootTab = "dashboard" | "escrows" | "disputes" | "profile";
type DashboardView = "home" | "transactions" | "notifications";

interface AppShellProps {
  deepLinkTarget?: DeepLinkTarget | null;
  onDeepLinkConsumed?: () => void;
}

export function AppShell({ deepLinkTarget, onDeepLinkConsumed }: AppShellProps) {
  const { user, session, authorizedFetch, refreshAccessToken, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<RootTab>("dashboard");
  const [activeEscrowId, setActiveEscrowId] = useState<string | null>(null);
  const [activeDisputeId, setActiveDisputeId] = useState<string | null>(null);
  const [isCreatingEscrow, setIsCreatingEscrow] = useState(false);
  const [dashboardView, setDashboardView] = useState<DashboardView>("home");

  useEffect(() => {
    if (!deepLinkTarget) return;

    if (deepLinkTarget.type === "dashboard") {
      setActiveTab("dashboard");
      setDashboardView("home");
      setActiveEscrowId(null);
      setActiveDisputeId(null);
      setIsCreatingEscrow(false);
    }

    if (deepLinkTarget.type === "notifications") {
      setActiveTab("dashboard");
      setDashboardView("notifications");
      setActiveEscrowId(null);
      setActiveDisputeId(null);
      setIsCreatingEscrow(false);
    }

    if (deepLinkTarget.type === "escrow") {
      setActiveTab("escrows");
      setActiveEscrowId(deepLinkTarget.escrowId);
      setActiveDisputeId(null);
      setIsCreatingEscrow(false);
    }

    if (deepLinkTarget.type === "dispute") {
      setActiveTab("disputes");
      setActiveDisputeId(deepLinkTarget.disputeId);
      setActiveEscrowId(null);
      setIsCreatingEscrow(false);
    }

    onDeepLinkConsumed?.();
  }, [deepLinkTarget, onDeepLinkConsumed]);

  const title = useMemo(() => {
    if (activeDisputeId) return "Dispute Thread";
    if (activeTab === "dashboard") {
      if (dashboardView === "transactions") return "Transactions";
      if (dashboardView === "notifications") return "Notifications";
      return "Dashboard";
    }
    if (activeTab === "escrows") {
      if (isCreatingEscrow) return "Create Escrow";
      return activeEscrowId ? "Escrow Detail" : "Escrows";
    }
    if (activeTab === "disputes") return "Disputes";
    return "Profile";
  }, [activeDisputeId, activeEscrowId, activeTab, dashboardView, isCreatingEscrow]);

  function resetScopedScreens(nextTab: RootTab) {
    setActiveTab(nextTab);
    setActiveDisputeId(null);
    setIsCreatingEscrow(false);
    setActiveEscrowId(null);
    setDashboardView("home");
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.brand}>SureDeal</Text>
        <Text style={styles.title}>{title}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {activeDisputeId ? (
          <DisputeThreadScreen
            disputeId={activeDisputeId}
            currentUserId={user?.id ?? ""}
            authorizedFetch={authorizedFetch}
            accessToken={session?.accessToken ?? null}
            refreshAccessToken={refreshAccessToken}
            onBack={() => setActiveDisputeId(null)}
          />
        ) : null}

        {!activeDisputeId && activeTab === "dashboard" && dashboardView === "home" && (
          <DashboardScreen
            authorizedFetch={authorizedFetch}
            onOpenEscrow={(escrowId) => {
              setActiveTab("escrows");
              setActiveEscrowId(escrowId);
            }}
            onOpenTransactions={() => setDashboardView("transactions")}
            onOpenNotifications={() => setDashboardView("notifications")}
          />
        )}

        {!activeDisputeId && activeTab === "dashboard" && dashboardView === "transactions" && (
          <TransactionsScreen
            authorizedFetch={authorizedFetch}
            accessToken={session?.accessToken ?? null}
            refreshAccessToken={refreshAccessToken}
            onBack={() => setDashboardView("home")}
            onOpenEscrow={(escrowId) => {
              setActiveTab("escrows");
              setDashboardView("home");
              setActiveEscrowId(escrowId);
            }}
          />
        )}

        {!activeDisputeId && activeTab === "dashboard" && dashboardView === "notifications" && (
          <NotificationsScreen
            authorizedFetch={authorizedFetch}
            onBack={() => setDashboardView("home")}
            onOpenEscrow={(escrowId) => {
              setActiveTab("escrows");
              setDashboardView("home");
              setActiveEscrowId(escrowId);
            }}
          />
        )}

        {!activeDisputeId &&
          activeTab === "escrows" &&
          (isCreatingEscrow ? (
            <CreateEscrowScreen
              authorizedFetch={authorizedFetch}
              onBack={() => setIsCreatingEscrow(false)}
              onCreated={(escrowId) => {
                setIsCreatingEscrow(false);
                if (escrowId) {
                  setActiveEscrowId(escrowId);
                }
              }}
            />
          ) : activeEscrowId ? (
            <EscrowDetailScreen
              escrowId={activeEscrowId}
              currentUserId={user?.id ?? ""}
              authorizedFetch={authorizedFetch}
              accessToken={session?.accessToken ?? null}
              refreshAccessToken={refreshAccessToken}
              onBack={() => setActiveEscrowId(null)}
              onOpenDisputeThread={(disputeId) => setActiveDisputeId(disputeId)}
            />
          ) : (
            <EscrowListScreen
              authorizedFetch={authorizedFetch}
              onOpenEscrow={(escrowId) => setActiveEscrowId(escrowId)}
              onCreateEscrow={() => setIsCreatingEscrow(true)}
            />
          ))}

        {!activeDisputeId && activeTab === "disputes" && (
          <DisputesScreen
            authorizedFetch={authorizedFetch}
            onOpenEscrow={(escrowId) => {
              setActiveTab("escrows");
              setActiveEscrowId(escrowId);
            }}
            onOpenDisputeThread={(disputeId) => setActiveDisputeId(disputeId)}
          />
        )}

        {!activeDisputeId && activeTab === "profile" && user && (
          <ProfileScreen
            user={user}
            signOut={signOut}
            authorizedFetch={authorizedFetch}
            accessToken={session?.accessToken ?? null}
            refreshAccessToken={refreshAccessToken}
          />
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        <TabButton
          label="Home"
          active={activeTab === "dashboard"}
          onPress={() => resetScopedScreens("dashboard")}
        />
        <TabButton
          label="Escrows"
          active={activeTab === "escrows"}
          onPress={() => resetScopedScreens("escrows")}
        />
        <TabButton
          label="Disputes"
          active={activeTab === "disputes"}
          onPress={() => resetScopedScreens("disputes")}
        />
        <TabButton
          label="Profile"
          active={activeTab === "profile"}
          onPress={() => resetScopedScreens("profile")}
        />
      </View>
    </SafeAreaView>
  );
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tabButton, active ? styles.tabButtonActive : null]} onPress={onPress}>
      <Text style={[styles.tabButtonText, active ? styles.tabButtonTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8faf3" },
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#e1e3dd",
    backgroundColor: "#fff",
    gap: 3,
  },
  brand: { fontSize: 28, fontWeight: "800", color: "#191c18" },
  title: { fontSize: 14, color: "#556152", fontWeight: "700" },
  content: { padding: 14, paddingBottom: 96 },
  tabBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    flexDirection: "row",
    padding: 6,
    gap: 6,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingVertical: 10,
  },
  tabButtonActive: { backgroundColor: "#c8f542" },
  tabButtonText: { fontSize: 12, color: "#556152", fontWeight: "700" },
  tabButtonTextActive: { color: "#3b4d00" },
});
