import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Sharing from "expo-sharing";
import type { MobileUser } from "../../types/auth";
import type { NotificationPreferences, UserProfile } from "../../types/domain";
import { downloadGovernanceExportToLocal } from "../../lib/api/documents";
import {
  disableMfa,
  enableMfa,
  getKycSession,
  getNotificationPreferences,
  getUserProfile,
  setupMfa,
  startKycSession,
  updateNotificationPreferences,
  updatePassword,
  updateUserProfile,
} from "../../lib/api/user-settings";

interface ProfileScreenProps {
  user: MobileUser;
  signOut: () => Promise<void>;
  authorizedFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  accessToken: string | null;
  refreshAccessToken: () => Promise<string | null>;
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: false,
  pushEnabled: true,
  updatedAt: null,
};

const KYC_DOCUMENT_OPTIONS = [
  { label: "NIN", value: "NIN" },
  { label: "Passport", value: "PASSPORT" },
  { label: "Driver's License", value: "DRIVERS_LICENSE" },
  { label: "Voter ID", value: "VOTER_ID" },
] as const;

export function ProfileScreen({
  user,
  signOut,
  authorizedFetch,
  accessToken,
  refreshAccessToken,
}: ProfileScreenProps) {
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [kycLoading, setKycLoading] = useState(false);
  const [downloadingGovernance, setDownloadingGovernance] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [preferences, setPreferences] =
    useState<NotificationPreferences>(DEFAULT_PREFERENCES);

  const [mfaSecret, setMfaSecret] = useState("");
  const [mfaUri, setMfaUri] = useState("");
  const [mfaCode, setMfaCode] = useState("");

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const [kycBvn, setKycBvn] = useState("");
  const [kycDocumentType, setKycDocumentType] =
    useState<(typeof KYC_DOCUMENT_OPTIONS)[number]["value"]>("NIN");
  const [kycIframeUrl, setKycIframeUrl] = useState<string | null>(null);
  const canDownloadGovernance = ["ADMIN", "SUPER_ADMIN", "TRUST_ADMIN", "OPS_ADMIN"].includes(
    profile?.role || user.role
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileResponse, preferencesResponse, kycResponse] = await Promise.all([
        getUserProfile(authorizedFetch),
        getNotificationPreferences(authorizedFetch),
        getKycSession(authorizedFetch),
      ]);

      setProfile(profileResponse.user);
      setPreferences(preferencesResponse.preferences ?? DEFAULT_PREFERENCES);
      setKycIframeUrl(kycResponse.session?.iframeUrl ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const canSaveProfile = useMemo(() => {
    if (!profile) return false;
    return !savingProfile;
  }, [profile, savingProfile]);

  const canUpdatePassword =
    !passwordLoading &&
    passwordForm.currentPassword.trim().length > 0 &&
    passwordForm.newPassword.trim().length > 0 &&
    passwordForm.confirmPassword.trim().length > 0;

  async function saveProfile() {
    if (!profile || !canSaveProfile) return;

    setSavingProfile(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateUserProfile(authorizedFetch, {
        name: profile.name || undefined,
        bio: profile.bio || undefined,
        phone: profile.phone || undefined,
        bankCode: profile.bankCode || undefined,
        bankAccountNo: profile.bankAccountNo || undefined,
      });
      setProfile(updated.user);
      setSuccess(updated.message || "Profile updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePreferences(next: NotificationPreferences) {
    setSavingPreferences(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateNotificationPreferences(authorizedFetch, {
        inAppEnabled: next.inAppEnabled,
        emailEnabled: next.emailEnabled,
        smsEnabled: next.smsEnabled,
        pushEnabled: next.pushEnabled,
      });
      setPreferences(updated.preferences);
      setSuccess(updated.message || "Notification preferences updated.");
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Failed to update preferences."
      );
    } finally {
      setSavingPreferences(false);
    }
  }

  async function startMfaSetup() {
    setMfaLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await setupMfa(authorizedFetch);
      setMfaSecret(result.secret || "");
      setMfaUri(result.otpauthUri || "");
      setSuccess(result.message || "MFA setup initialized.");
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Unable to setup MFA.");
    } finally {
      setMfaLoading(false);
    }
  }

  async function submitMfaEnable() {
    setMfaLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await enableMfa(authorizedFetch, mfaCode.trim());
      setSuccess(result.message || "MFA enabled.");
      setMfaCode("");
      setMfaSecret("");
      setMfaUri("");
      await load();
    } catch (enableError) {
      setError(enableError instanceof Error ? enableError.message : "Unable to enable MFA.");
    } finally {
      setMfaLoading(false);
    }
  }

  async function submitMfaDisable() {
    setMfaLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await disableMfa(authorizedFetch, mfaCode.trim());
      setSuccess(result.message || "MFA disabled.");
      setMfaCode("");
      await load();
    } catch (disableError) {
      setError(disableError instanceof Error ? disableError.message : "Unable to disable MFA.");
    } finally {
      setMfaLoading(false);
    }
  }

  async function submitPasswordUpdate() {
    if (!canUpdatePassword) return;
    setPasswordLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await updatePassword(authorizedFetch, passwordForm);
      setSuccess(result.message || "Password updated.");
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "Unable to update password.");
    } finally {
      setPasswordLoading(false);
    }
  }

  async function submitKyc() {
    if (!/^\d{11}$/.test(kycBvn.trim())) {
      setError("BVN must be 11 digits.");
      return;
    }
    setKycLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await startKycSession(authorizedFetch, {
        bvn: kycBvn.trim(),
        documentType: kycDocumentType,
      });
      if (result.session?.iframeUrl) {
        setKycIframeUrl(result.session.iframeUrl);
      }
      setSuccess(result.message || "KYC session started.");
      await load();
    } catch (kycError) {
      setError(kycError instanceof Error ? kycError.message : "Unable to start KYC.");
    } finally {
      setKycLoading(false);
    }
  }

  async function downloadGovernanceExport() {
    setDownloadingGovernance(true);
    setError(null);
    setSuccess(null);
    try {
      const downloaded = await downloadGovernanceExportToLocal({
        accessToken,
        refreshAccessToken,
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(downloaded.fileUri, {
          dialogTitle: "Governance extract",
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
        });
      }
      setSuccess(`Governance export saved to ${downloaded.fileUri}`);
    } catch (downloadError) {
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : "Failed to download governance export."
      );
    } finally {
      setDownloadingGovernance(false);
    }
  }

  if (loading) {
    return <ActivityIndicator color="#4f6600" style={{ marginTop: 24 }} />;
  }

  if (!profile) {
    return <Text style={styles.error}>{error ?? "Profile unavailable."}</Text>;
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={styles.name}>{profile.name ?? "SureDeal User"}</Text>
        <Text style={styles.meta}>{profile.email}</Text>
        <Text style={styles.meta}>
          Role: {profile.role} | KYC: {profile.kycStatus}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Profile</Text>
        <Text style={styles.inputLabel}>Full name</Text>
        <TextInput
          value={profile.name ?? ""}
          onChangeText={(value) => setProfile((current) => (current ? { ...current, name: value } : current))}
          style={styles.input}
          placeholder="Your full name"
        />
        <Text style={styles.inputLabel}>Phone</Text>
        <TextInput
          value={profile.phone ?? ""}
          onChangeText={(value) => setProfile((current) => (current ? { ...current, phone: value } : current))}
          style={styles.input}
          placeholder="+234..."
          keyboardType="phone-pad"
        />
        <Text style={styles.inputLabel}>Bio</Text>
        <TextInput
          value={profile.bio ?? ""}
          onChangeText={(value) => setProfile((current) => (current ? { ...current, bio: value } : current))}
          style={[styles.input, styles.textArea]}
          placeholder="Business description"
          multiline
        />
        <Text style={styles.inputLabel}>Bank code</Text>
        <TextInput
          value={profile.bankCode ?? ""}
          onChangeText={(value) =>
            setProfile((current) => (current ? { ...current, bankCode: value, bankAccountName: null } : current))
          }
          style={styles.input}
          placeholder="e.g. 058"
        />
        <Text style={styles.inputLabel}>Bank account number</Text>
        <TextInput
          value={profile.bankAccountNo ?? ""}
          onChangeText={(value) =>
            setProfile((current) => (current ? { ...current, bankAccountNo: value, bankAccountName: null } : current))
          }
          style={styles.input}
          placeholder="10-digit account number"
          keyboardType="number-pad"
        />
        <Text style={styles.meta}>
          Resolved account name: {profile.bankAccountName || "Not resolved yet"}
        </Text>
        <Pressable
          style={[styles.primaryButton, !canSaveProfile ? styles.disabledButton : null]}
          disabled={!canSaveProfile}
          onPress={() => void saveProfile()}
        >
          <Text style={styles.primaryButtonText}>
            {savingProfile ? "Saving..." : "Save Profile"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Notification Preferences</Text>
        <PreferenceRow
          label="In-app"
          value={preferences.inAppEnabled}
          disabled={savingPreferences}
          onChange={(value) => {
            const next = { ...preferences, inAppEnabled: value };
            setPreferences(next);
            void savePreferences(next);
          }}
        />
        <PreferenceRow
          label="Email"
          value={preferences.emailEnabled}
          disabled={savingPreferences}
          onChange={(value) => {
            const next = { ...preferences, emailEnabled: value };
            setPreferences(next);
            void savePreferences(next);
          }}
        />
        <PreferenceRow
          label="SMS"
          value={preferences.smsEnabled}
          disabled={savingPreferences}
          onChange={(value) => {
            const next = { ...preferences, smsEnabled: value };
            setPreferences(next);
            void savePreferences(next);
          }}
        />
        <PreferenceRow
          label="Push"
          value={preferences.pushEnabled}
          disabled={savingPreferences}
          onChange={(value) => {
            const next = { ...preferences, pushEnabled: value };
            setPreferences(next);
            void savePreferences(next);
          }}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>KYC</Text>
        <Text style={styles.meta}>Status: {profile.kycStatus}</Text>
        <TextInput
          value={kycBvn}
          onChangeText={(value) => setKycBvn(value.replace(/\D/g, "").slice(0, 11))}
          style={styles.input}
          placeholder="11-digit BVN"
          keyboardType="number-pad"
        />
        <View style={styles.chipRow}>
          {KYC_DOCUMENT_OPTIONS.map((option) => (
            <Pressable
              key={option.value}
              style={[styles.chip, kycDocumentType === option.value ? styles.chipActive : null]}
              onPress={() => setKycDocumentType(option.value)}
            >
              <Text
                style={[
                  styles.chipText,
                  kycDocumentType === option.value ? styles.chipTextActive : null,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          style={[styles.secondaryButton, kycLoading ? styles.disabledButton : null]}
          disabled={kycLoading}
          onPress={() => void submitKyc()}
        >
          <Text style={styles.secondaryButtonText}>
            {kycLoading ? "Starting..." : "Start KYC"}
          </Text>
        </Pressable>
        {kycIframeUrl ? (
          <Pressable style={styles.linkButton} onPress={() => void Linking.openURL(kycIframeUrl)}>
            <Text style={styles.linkButtonText}>Open Verification Session</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Security</Text>
        <Text style={styles.meta}>MFA: {profile.mfaEnabled ? "Enabled" : "Disabled"}</Text>
        {!profile.mfaEnabled ? (
          <Pressable
            style={[styles.secondaryButton, mfaLoading ? styles.disabledButton : null]}
            disabled={mfaLoading}
            onPress={() => void startMfaSetup()}
          >
            <Text style={styles.secondaryButtonText}>
              {mfaLoading ? "Preparing..." : "Setup Authenticator"}
            </Text>
          </Pressable>
        ) : null}
        {mfaSecret ? <Text style={styles.meta}>Secret: {mfaSecret}</Text> : null}
        {mfaUri ? <Text style={styles.meta}>URI: {mfaUri}</Text> : null}
        <TextInput
          value={mfaCode}
          onChangeText={(value) => setMfaCode(value.replace(/\D/g, "").slice(0, 6))}
          style={styles.input}
          placeholder="6-digit MFA code"
          keyboardType="number-pad"
        />
        {!profile.mfaEnabled ? (
          <Pressable
            style={[styles.primaryButton, mfaLoading ? styles.disabledButton : null]}
            disabled={mfaLoading}
            onPress={() => void submitMfaEnable()}
          >
            <Text style={styles.primaryButtonText}>
              {mfaLoading ? "Enabling..." : "Enable MFA"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.dangerButton, mfaLoading ? styles.disabledButton : null]}
            disabled={mfaLoading}
            onPress={() => void submitMfaDisable()}
          >
            <Text style={styles.dangerButtonText}>
              {mfaLoading ? "Disabling..." : "Disable MFA"}
            </Text>
          </Pressable>
        )}

        <Text style={styles.inputLabel}>Current password</Text>
        <TextInput
          secureTextEntry
          value={passwordForm.currentPassword}
          onChangeText={(value) => setPasswordForm((prev) => ({ ...prev, currentPassword: value }))}
          style={styles.input}
          placeholder="Current password"
        />
        <Text style={styles.inputLabel}>New password</Text>
        <TextInput
          secureTextEntry
          value={passwordForm.newPassword}
          onChangeText={(value) => setPasswordForm((prev) => ({ ...prev, newPassword: value }))}
          style={styles.input}
          placeholder="New password"
        />
        <Text style={styles.inputLabel}>Confirm new password</Text>
        <TextInput
          secureTextEntry
          value={passwordForm.confirmPassword}
          onChangeText={(value) => setPasswordForm((prev) => ({ ...prev, confirmPassword: value }))}
          style={styles.input}
          placeholder="Confirm new password"
        />
        <Pressable
          style={[styles.secondaryButton, !canUpdatePassword ? styles.disabledButton : null]}
          disabled={!canUpdatePassword}
          onPress={() => void submitPasswordUpdate()}
        >
          <Text style={styles.secondaryButtonText}>
            {passwordLoading ? "Updating..." : "Update Password"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Documents</Text>
        <Text style={styles.meta}>
          Payment receipts are available under each transaction detail. Dispute reports are
          available in each dispute thread.
        </Text>
        <Pressable
          style={[styles.secondaryButton, (!canDownloadGovernance || downloadingGovernance) ? styles.disabledButton : null]}
          disabled={!canDownloadGovernance || downloadingGovernance}
          onPress={() => void downloadGovernanceExport()}
        >
          <Text style={styles.secondaryButtonText}>
            {downloadingGovernance ? "Downloading..." : "Download Governance Export"}
          </Text>
        </Pressable>
        {!canDownloadGovernance ? (
          <Text style={styles.meta}>Governance export is available only to admin roles.</Text>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}

      <Pressable style={styles.signOutButton} onPress={() => void signOut()}>
        <Text style={styles.signOutButtonText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

function PreferenceRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.preferenceRow}>
      <Text style={styles.preferenceLabel}>{label}</Text>
      <Switch value={value} disabled={disabled} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 24 },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 12,
    gap: 8,
  },
  name: { fontSize: 18, color: "#191c18", fontWeight: "800" },
  meta: { fontSize: 12, color: "#556152" },
  sectionTitle: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#747963",
    fontWeight: "700",
  },
  inputLabel: { fontSize: 11, color: "#747963", fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: "#f8faf3",
    color: "#191c18",
  },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { borderColor: "#c8f542", backgroundColor: "#c8f542" },
  chipText: { color: "#556152", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#3b4d00" },
  preferenceRow: {
    borderWidth: 1,
    borderColor: "#e1e3dd",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  preferenceLabel: { color: "#191c18", fontWeight: "700", fontSize: 13 },
  primaryButton: {
    borderRadius: 999,
    backgroundColor: "#c8f542",
    alignItems: "center",
    paddingVertical: 10,
  },
  primaryButtonText: { color: "#3b4d00", fontWeight: "800", fontSize: 13 },
  secondaryButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6dacf",
    backgroundColor: "#fff",
    alignItems: "center",
    paddingVertical: 10,
  },
  secondaryButtonText: { color: "#3b4d00", fontWeight: "700", fontSize: 13 },
  dangerButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#ba1a1a",
    backgroundColor: "#fff",
    alignItems: "center",
    paddingVertical: 10,
  },
  dangerButtonText: { color: "#ba1a1a", fontWeight: "700", fontSize: 13 },
  linkButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#007431",
    backgroundColor: "#fff",
    alignItems: "center",
    paddingVertical: 10,
  },
  linkButtonText: { color: "#007431", fontWeight: "700", fontSize: 13 },
  signOutButton: {
    borderRadius: 999,
    backgroundColor: "#c8f542",
    alignItems: "center",
    paddingVertical: 12,
  },
  signOutButtonText: { color: "#3b4d00", fontSize: 14, fontWeight: "800" },
  disabledButton: { opacity: 0.5 },
  error: { color: "#ba1a1a", fontSize: 12 },
  success: { color: "#006e2d", fontSize: 12 },
});
