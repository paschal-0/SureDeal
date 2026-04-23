import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { createEscrow, verifyCounterparty } from "../../lib/api/escrows";
import type { AuthorizedFetch } from "../../lib/api/escrows";

interface CreateEscrowScreenProps {
  authorizedFetch: AuthorizedFetch;
  onBack: () => void;
  onCreated: (escrowId?: string) => void;
}

type EscrowCategory = "PRODUCT" | "SERVICE" | "VEHICLE" | "PROPERTY" | "DIGITAL_GOODS" | "OTHER";
type InitiatorRole = "BUYER" | "SELLER";

const CATEGORY_OPTIONS: Array<{ label: string; value: EscrowCategory }> = [
  { label: "Product", value: "PRODUCT" },
  { label: "Service", value: "SERVICE" },
  { label: "Vehicle", value: "VEHICLE" },
  { label: "Property", value: "PROPERTY" },
  { label: "Digital", value: "DIGITAL_GOODS" },
  { label: "Other", value: "OTHER" },
];

export function CreateEscrowScreen({
  authorizedFetch,
  onBack,
  onCreated,
}: CreateEscrowScreenProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amountText, setAmountText] = useState("");
  const [counterpartyEmail, setCounterpartyEmail] = useState("");
  const [initiatorRole, setInitiatorRole] = useState<InitiatorRole>("BUYER");
  const [category, setCategory] = useState<EscrowCategory>("PRODUCT");
  const [inspectionPeriod, setInspectionPeriod] = useState("3");
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [verification, setVerification] = useState<{
    canProceed: boolean;
    message: string;
  } | null>(null);

  const amount = useMemo(() => Number.parseFloat(amountText), [amountText]);
  const inspectionDays = useMemo(
    () => Number.parseInt(inspectionPeriod, 10) || 3,
    [inspectionPeriod]
  );

  const formValidationError = useMemo(() => {
    if (title.trim().length < 3) return "Title must be at least 3 characters.";
    if (!Number.isFinite(amount) || amount < 500) return "Amount must be at least ₦500.";
    if (counterpartyEmail.trim().length < 3 || !counterpartyEmail.includes("@")) {
      return "Enter a valid counterparty email.";
    }
    if (inspectionDays < 1 || inspectionDays > 14) {
      return "Inspection period must be between 1 and 14 days.";
    }
    return null;
  }, [amount, counterpartyEmail, inspectionDays, title]);

  const canVerify = !verifying && !submitting && formValidationError === null;
  const canSubmit =
    !verifying &&
    !submitting &&
    verification?.canProceed === true &&
    formValidationError === null;

  async function runCounterpartyCheck() {
    if (!canVerify) return;
    setVerifying(true);
    setError(null);
    setSuccess(null);
    setVerification(null);

    try {
      const result = await verifyCounterparty(authorizedFetch, {
        email: counterpartyEmail.trim().toLowerCase(),
        initiatorRole,
        amountNgn: amount,
      });
      setVerification({ canProceed: result.canProceed, message: result.message });
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  }

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await createEscrow(authorizedFetch, {
        title: title.trim(),
        description: description.trim() || undefined,
        amount,
        currency: "NGN",
        category,
        initiatorRole,
        counterpartyEmail: counterpartyEmail.trim().toLowerCase(),
        inspectionPeriod: inspectionDays,
      });

      setSuccess(response.message || "Escrow created.");
      onCreated(response.escrow?.id);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Failed to create escrow.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable style={styles.backButton} onPress={onBack}>
        <Text style={styles.backButtonText}>Back</Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.heading}>Create Escrow</Text>

        <Text style={styles.label}>Initiator Role</Text>
        <View style={styles.roleRow}>
          <RoleChip
            label="I am Buyer"
            active={initiatorRole === "BUYER"}
            onPress={() => setInitiatorRole("BUYER")}
          />
          <RoleChip
            label="I am Seller"
            active={initiatorRole === "SELLER"}
            onPress={() => setInitiatorRole("SELLER")}
          />
        </View>

        <Text style={styles.label}>Title</Text>
        <TextInput
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setVerification(null);
          }}
          placeholder="Deal title"
          style={styles.input}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setVerification(null);
          }}
          placeholder="Describe the deal terms"
          style={[styles.input, styles.textArea]}
          multiline
        />

        <Text style={styles.label}>Amount (NGN)</Text>
        <TextInput
          value={amountText}
          onChangeText={(value) => {
            setAmountText(value.replace(/[^0-9.]/g, ""));
            setVerification(null);
          }}
          keyboardType="decimal-pad"
          placeholder="15000"
          style={styles.input}
        />

        <Text style={styles.label}>
          {initiatorRole === "BUYER" ? "Seller Email" : "Buyer Email"}
        </Text>
        <TextInput
          value={counterpartyEmail}
          onChangeText={(value) => {
            setCounterpartyEmail(value);
            setVerification(null);
          }}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="counterparty@example.com"
          style={styles.input}
        />

        <Text style={styles.label}>Category</Text>
        <View style={styles.categoryGrid}>
          {CATEGORY_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              onPress={() => setCategory(option.value)}
              style={[
                styles.categoryChip,
                category === option.value ? styles.categoryChipActive : null,
              ]}
            >
              <Text
                style={[
                  styles.categoryChipText,
                  category === option.value ? styles.categoryChipTextActive : null,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Inspection Days (1-14)</Text>
        <TextInput
          value={inspectionPeriod}
          onChangeText={(value) => {
            setInspectionPeriod(value.replace(/[^0-9]/g, ""));
            setVerification(null);
          }}
          keyboardType="number-pad"
          placeholder="3"
          style={styles.input}
        />

        {formValidationError ? <Text style={styles.error}>{formValidationError}</Text> : null}
        {verification ? (
          <Text style={verification.canProceed ? styles.success : styles.error}>
            {verification.message}
          </Text>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}

        <View style={styles.actions}>
          <Pressable
            style={[styles.secondaryButton, !canVerify ? styles.disabledButton : null]}
            onPress={() => void runCounterpartyCheck()}
            disabled={!canVerify}
          >
            <Text style={styles.secondaryButtonText}>
              {verifying ? "Checking..." : "Validate Counterparty"}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.primaryButton, !canSubmit ? styles.disabledButton : null]}
            onPress={() => void submit()}
            disabled={!canSubmit}
          >
            <Text style={styles.primaryButtonText}>
              {submitting ? "Submitting..." : "Create Escrow"}
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function RoleChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.roleChip, active ? styles.roleChipActive : null]} onPress={onPress}>
      <Text style={[styles.roleChipText, active ? styles.roleChipTextActive : null]}>{label}</Text>
    </Pressable>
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
  heading: { fontSize: 18, fontWeight: "800", color: "#191c18" },
  label: {
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: "#747963",
    fontWeight: "700",
  },
  roleRow: { flexDirection: "row", gap: 8 },
  roleChip: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 8,
    alignItems: "center",
  },
  roleChipActive: {
    backgroundColor: "#c8f542",
    borderColor: "#c8f542",
  },
  roleChipText: { color: "#556152", fontSize: 12, fontWeight: "700" },
  roleChipTextActive: { color: "#3b4d00" },
  input: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: "#f8faf3",
    color: "#191c18",
  },
  textArea: { minHeight: 82, textAlignVertical: "top" },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  categoryChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  categoryChipActive: { borderColor: "#c8f542", backgroundColor: "#c8f542" },
  categoryChipText: { color: "#556152", fontSize: 12, fontWeight: "700" },
  categoryChipTextActive: { color: "#3b4d00" },
  actions: { gap: 8, marginTop: 4 },
  secondaryButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingVertical: 10,
    alignItems: "center",
  },
  secondaryButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 13 },
  primaryButton: {
    borderRadius: 999,
    backgroundColor: "#c8f542",
    paddingVertical: 11,
    alignItems: "center",
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 14 },
  disabledButton: { opacity: 0.5 },
  error: { fontSize: 12, color: "#ba1a1a" },
  success: { fontSize: 12, color: "#006e2d" },
});
