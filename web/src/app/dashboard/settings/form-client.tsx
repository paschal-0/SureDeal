"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BellRing, Loader2, Mail, MessageSquare, Smartphone } from "lucide-react";
import { NIGERIAN_BANKS } from "@/lib/banks";

interface SettingsFormProps {
  user: {
    name: string | null;
    bio: string | null;
    email: string;
    phone: string | null;
    role: string;
    kycStatus: string;
    mfaEnabled: boolean;
    bankName: string | null;
    bankAccountNo: string | null;
    bankAccountName: string | null;
    bankCode: string | null;
  };
  notificationPreferences: {
    inAppEnabled: boolean;
    emailEnabled: boolean;
    smsEnabled: boolean;
    pushEnabled: boolean;
  };
}

function supportsDevicePush() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function base64UrlToUint8Array(base64Url: string) {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

const ROLE_LABEL: Record<string, string> = {
  BUYER: "Buyer",
  SELLER: "Seller",
  ADMIN: "Admin (Legacy)",
  SUPER_ADMIN: "Super Admin",
  TRUST_ADMIN: "Trust Admin",
  OPS_ADMIN: "Operations Admin",
};

const KYC_LABEL: Record<string, string> = {
  NONE: "Tier 0",
  PENDING: "Tier 1 (Pending)",
  VERIFIED: "Tier 2 Verified",
  REJECTED: "Tier 1 Rejected",
};

export function SettingsForm({ user, notificationPreferences }: SettingsFormProps) {
  const [form, setForm] = useState({
    name: user.name || "",
    bio: user.bio || "",
    phone: user.phone || "",
    bankCode: user.bankCode || "",
    bankName: user.bankName || "",
    bankAccountNo: user.bankAccountNo || "",
    bankAccountName: user.bankAccountName || "",
    inAppEnabled: notificationPreferences.inAppEnabled,
    emailEnabled: notificationPreferences.emailEnabled,
    smsEnabled: notificationPreferences.smsEnabled,
    pushEnabled: notificationPreferences.pushEnabled,
  });

  const [savedPreferences, setSavedPreferences] = useState(notificationPreferences);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [mfaEnabled, setMfaEnabled] = useState(Boolean(user.mfaEnabled));
  const [mfaSecret, setMfaSecret] = useState("");
  const [mfaUri, setMfaUri] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaMessage, setMfaMessage] = useState("");
  const [mfaError, setMfaError] = useState("");

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [pushSupport, setPushSupport] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported">("unsupported");

  const selectedBank = useMemo(() => NIGERIAN_BANKS.find((bank) => bank.code === form.bankCode), [form.bankCode]);

  useEffect(() => {
    if (!supportsDevicePush()) {
      setPushSupport(false);
      setPushPermission("unsupported");
      return;
    }
    setPushSupport(true);
    setPushPermission(Notification.permission);
  }, []);

  const ensurePushSubscription = async () => {
    if (!supportsDevicePush()) throw new Error("Push notifications are not supported on this device/browser.");

    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) throw new Error("Push is not configured yet. Contact support.");

    let permission = Notification.permission;
    if (permission !== "granted") {
      permission = await Notification.requestPermission();
      setPushPermission(permission);
    }
    if (permission !== "granted") throw new Error("Notification permission is required to enable device push.");

    const registration = await navigator.serviceWorker.register("/sw.js");
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToUint8Array(vapidPublicKey),
      });
    }

    const serialized = subscription.toJSON();
    const endpoint = serialized.endpoint;
    const p256dh = serialized.keys?.p256dh;
    const authKey = serialized.keys?.auth;
    if (!endpoint || !p256dh || !authKey) throw new Error("Failed to create a valid push subscription.");

    const response = await fetch("/api/users/me/push-subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint, keys: { p256dh, auth: authKey }, userAgent: navigator.userAgent }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Unable to save push subscription.");
  };

  const removePushSubscriptionFromDevice = async () => {
    if (!supportsDevicePush()) return;
    const registration = await navigator.serviceWorker.getRegistration("/sw.js");
    const fallbackRegistration = registration || (await navigator.serviceWorker.getRegistration());
    if (!fallbackRegistration) return;

    const subscription = await fallbackRegistration.pushManager.getSubscription();
    if (!subscription) return;

    try {
      await fetch("/api/users/me/push-subscriptions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
    } catch {
      // Best effort only.
    }

    await subscription.unsubscribe().catch(() => undefined);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      if (form.pushEnabled) {
        await ensurePushSubscription();
      }

      const profileResponse = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name || undefined,
          bio: form.bio || undefined,
          phone: form.phone || undefined,
          bankCode: form.bankCode || undefined,
          bankName: selectedBank?.name || form.bankName || undefined,
          bankAccountNo: form.bankAccountNo || undefined,
        }),
      });

      const profileData = await profileResponse.json();
      if (!profileResponse.ok) {
        setError(profileData.error || "Failed to update profile");
        setLoading(false);
        return;
      }

      setForm((prev) => ({
        ...prev,
        name: profileData.user.name || "",
        bio: profileData.user.bio || "",
        phone: profileData.user.phone || "",
        bankCode: profileData.user.bankCode || "",
        bankName: profileData.user.bankName || "",
        bankAccountNo: profileData.user.bankAccountNo || "",
        bankAccountName: profileData.user.bankAccountName || "",
      }));

      const preferencesResponse = await fetch("/api/users/me/notification-preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inAppEnabled: form.inAppEnabled,
          emailEnabled: form.emailEnabled,
          smsEnabled: form.smsEnabled,
          pushEnabled: form.pushEnabled,
        }),
      });

      const preferencesData = await preferencesResponse.json();
      if (!preferencesResponse.ok) {
        setError(preferencesData.error || "Failed to update notification preferences");
        setLoading(false);
        return;
      }

      setSavedPreferences({
        inAppEnabled: preferencesData.preferences?.inAppEnabled ?? form.inAppEnabled,
        emailEnabled: preferencesData.preferences?.emailEnabled ?? form.emailEnabled,
        smsEnabled: preferencesData.preferences?.smsEnabled ?? form.smsEnabled,
        pushEnabled: preferencesData.preferences?.pushEnabled ?? form.pushEnabled,
      });

      if (!form.pushEnabled && savedPreferences.pushEnabled) {
        await removePushSubscriptionFromDevice();
      }

      setSuccess("Settings updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSetup = async () => {
    setMfaLoading(true);
    setMfaMessage("");
    setMfaError("");
    try {
      const response = await fetch("/api/users/me/mfa/setup", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMfaError(payload.error || "Unable to initialize MFA setup.");
        return;
      }
      setMfaSecret(payload.secret || "");
      setMfaUri(payload.otpauthUri || "");
      setMfaMessage(payload.message || "MFA setup initialized.");
    } catch {
      setMfaError("Unable to initialize MFA setup.");
    } finally {
      setMfaLoading(false);
    }
  };

  const handleMfaEnable = async () => {
    setMfaLoading(true);
    setMfaMessage("");
    setMfaError("");
    try {
      const response = await fetch("/api/users/me/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMfaError(payload.error || "Unable to enable MFA.");
        return;
      }
      setMfaEnabled(true);
      setMfaSecret("");
      setMfaUri("");
      setMfaCode("");
      setMfaMessage(payload.message || "MFA enabled.");
    } catch {
      setMfaError("Unable to enable MFA.");
    } finally {
      setMfaLoading(false);
    }
  };

  const handleMfaDisable = async () => {
    setMfaLoading(true);
    setMfaMessage("");
    setMfaError("");
    try {
      const response = await fetch("/api/users/me/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMfaError(payload.error || "Unable to disable MFA.");
        return;
      }
      setMfaEnabled(false);
      setMfaCode("");
      setMfaMessage(payload.message || "MFA disabled.");
    } catch {
      setMfaError("Unable to disable MFA.");
    } finally {
      setMfaLoading(false);
    }
  };

  const handlePasswordUpdate = async () => {
    setPasswordLoading(true);
    setPasswordError("");
    setPasswordMessage("");
    try {
      const response = await fetch("/api/users/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(passwordForm),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setPasswordError(payload.error || "Unable to update password.");
        return;
      }
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPasswordMessage(payload.message || "Password updated.");
    } catch {
      setPasswordError("Unable to update password.");
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="space-y-12">
      <form onSubmit={handleSave} className="space-y-8">
        <section className="rounded-3xl bg-white dark:bg-[#111A42] p-6 space-y-4">
          <h2 className="text-2xl font-bold">Profile</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm">Full Name
              <input className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} maxLength={100} />
            </label>
            <label className="text-sm">Email
              <input className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={user.email} disabled />
            </label>
            <label className="text-sm md:col-span-2">Phone
              <input className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.phone} onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))} />
            </label>
            <label className="text-sm md:col-span-2">Bio / Business Description
              <textarea className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.bio} onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))} rows={3} />
            </label>
          </div>
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">Role: {ROLE_LABEL[user.role] || user.role} | KYC: {KYC_LABEL[user.kycStatus] || user.kycStatus}</p>
        </section>

        <section className="rounded-3xl bg-white dark:bg-[#111A42] p-6 space-y-4">
          <h2 className="text-2xl font-bold">Payout</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="text-sm">Bank
              <select className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.bankCode} onChange={(e) => {
                const bank = NIGERIAN_BANKS.find((item) => item.code === e.target.value);
                setForm((prev) => ({ ...prev, bankCode: e.target.value, bankName: bank?.name || "", bankAccountName: "" }));
              }}>
                <option value="">Select bank code</option>
                {NIGERIAN_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.code}>{bank.code} - {bank.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">Account Number
              <input className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.bankAccountNo} onChange={(e) => setForm((prev) => ({ ...prev, bankAccountNo: e.target.value.replace(/\s+/g, ""), bankAccountName: "" }))} />
            </label>
            <label className="text-sm">Resolved Name
              <input className="mt-1 w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" value={form.bankAccountName} readOnly />
            </label>
          </div>
          <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">Preview: {selectedBank?.name || form.bankName || "No bank selected"} {form.bankAccountNo ? `(****${form.bankAccountNo.slice(-4)})` : ""}</p>
        </section>
        <section className="rounded-3xl bg-white dark:bg-[#111A42] p-6 space-y-4">
          <h2 className="text-2xl font-bold">Notifications</h2>
          <div className="space-y-3">
            <ToggleCard title="In-app Push" description="Real-time alerts for escrow events" enabled={form.inAppEnabled} onToggle={() => setForm((prev) => ({ ...prev, inAppEnabled: !prev.inAppEnabled }))} icon={<Smartphone className="h-5 w-5" />} />
            <ToggleCard title="Email" description="Weekly summaries and receipts" enabled={form.emailEnabled} onToggle={() => setForm((prev) => ({ ...prev, emailEnabled: !prev.emailEnabled }))} icon={<Mail className="h-5 w-5" />} />
            <ToggleCard title="SMS" description="Critical alerts" enabled={form.smsEnabled} onToggle={() => setForm((prev) => ({ ...prev, smsEnabled: !prev.smsEnabled }))} icon={<MessageSquare className="h-5 w-5" />} />
            <ToggleCard title="Device Push" description="Native browser notifications" enabled={form.pushEnabled} onToggle={() => setForm((prev) => ({ ...prev, pushEnabled: !prev.pushEnabled }))} icon={<BellRing className="h-5 w-5" />} />
          </div>
          <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">Device support: {pushSupport ? "Supported" : "Not supported"} {pushSupport ? `| Permission: ${pushPermission}` : ""}</p>
        </section>

        {error ? <p className="text-sm text-[#93000A]">{error}</p> : null}
        {success ? <p className="text-sm text-[#007431]">{success}</p> : null}

        <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-8 py-3 text-sm font-bold text-[#566E00] disabled:opacity-70">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save Settings
        </button>
      </form>

      <section className="rounded-3xl bg-white dark:bg-[#111A42] p-6 space-y-6">
        <div>
          <h2 className="text-2xl font-bold">Security</h2>
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">Configure MFA and password rotation.</p>
        </div>

        <div className="space-y-3 border border-[#C4C9AF] dark:border-[#2A3550] rounded-2xl p-4">
          <p className="font-semibold">Authenticator App (TOTP)</p>
          <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">Status: {mfaEnabled ? "Enabled" : "Disabled"}</p>
          {!mfaEnabled ? (
            <button type="button" onClick={handleMfaSetup} disabled={mfaLoading} className="rounded-xl bg-[#191C18] px-4 py-2 text-sm font-bold text-white disabled:opacity-70">
              {mfaLoading ? "Preparing..." : "Start 2FA Setup"}
            </button>
          ) : null}

          {mfaSecret ? (
            <div className="rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] p-3 text-xs space-y-2">
              <p>Secret:</p>
              <p className="font-mono break-all">{mfaSecret}</p>
              {mfaUri ? <p className="font-mono break-all">{mfaUri}</p> : null}
            </div>
          ) : null}

          <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" className="w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3 font-mono" />
          {!mfaEnabled ? (
            <button type="button" onClick={handleMfaEnable} disabled={mfaLoading || !mfaSecret} className="rounded-xl bg-[#C8F542] px-4 py-2 text-sm font-bold text-[#566E00] disabled:opacity-70">
              {mfaLoading ? "Enabling..." : "Enable 2FA"}
            </button>
          ) : (
            <button type="button" onClick={handleMfaDisable} disabled={mfaLoading} className="rounded-xl border border-[#BA1A1A] px-4 py-2 text-sm font-bold text-[#BA1A1A] disabled:opacity-70">
              {mfaLoading ? "Disabling..." : "Disable 2FA"}
            </button>
          )}
          {mfaError ? <p className="text-sm text-[#93000A]">{mfaError}</p> : null}
          {mfaMessage ? <p className="text-sm text-[#007431]">{mfaMessage}</p> : null}
        </div>

        <div className="space-y-3 border border-[#C4C9AF] dark:border-[#2A3550] rounded-2xl p-4">
          <p className="font-semibold">Change Password</p>
          <input type="password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))} placeholder="Current password" className="w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" />
          <input type="password" value={passwordForm.newPassword} onChange={(e) => setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))} placeholder="New password" className="w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" />
          <input type="password" value={passwordForm.confirmPassword} onChange={(e) => setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))} placeholder="Confirm new password" className="w-full rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-3" />
          <button type="button" onClick={handlePasswordUpdate} disabled={passwordLoading} className="rounded-xl bg-[#191C18] px-4 py-2 text-sm font-bold text-white disabled:opacity-70">
            {passwordLoading ? "Updating..." : "Update Password"}
          </button>
          {passwordError ? <p className="text-sm text-[#93000A]">{passwordError}</p> : null}
          {passwordMessage ? <p className="text-sm text-[#007431]">{passwordMessage}</p> : null}
        </div>

        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#BA1A1A]">
          <AlertTriangle className="h-4 w-4" />
          {mfaEnabled ? "2FA Active" : "2FA Recommended"}
        </div>
      </section>
    </div>
  );
}

function ToggleCard({
  title,
  description,
  enabled,
  onToggle,
  icon,
}: {
  title: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-[#F8FAF3] p-4 dark:bg-[#0B1227] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white dark:bg-[#111A42]">{icon}</div>
        <div>
          <h3 className="font-bold">{title}</h3>
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">{description}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggle}
        className={`relative h-7 w-12 self-end rounded-full transition-colors sm:self-auto ${enabled ? "bg-[#C8F542]" : "bg-[#E1E3DD] dark:bg-[#1B2540]"}`}
        role="switch"
        aria-checked={enabled}
        aria-label={`Toggle ${title}`}
      >
        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : "translate-x-0"}`} />
      </button>
    </div>
  );
}
