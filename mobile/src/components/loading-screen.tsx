import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from "react-native";

export function LoadingScreen({ label }: { label?: string }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <ActivityIndicator color="#4f6600" size="large" />
        <Text style={styles.label}>{label ?? "Loading..."}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f8faf3",
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  label: {
    color: "#556152",
    fontSize: 14,
    fontWeight: "600",
  },
});

