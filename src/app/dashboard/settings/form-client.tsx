"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Building2,
  CheckCircle2,
  Landmark,
  Loader2,
  Mail,
  MessageSquare,
  Shield,
  Smartphone,
  User,
} from "lucide-react";
import { NIGERIAN_BANKS } from "@/lib/banks";

interface SettingsFormProps {
  user: {
    name: string | null;
    email: string;
    phone: string | null;
    role: string;
    kycStatus: string;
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
  const [savedProfile, setSavedProfile] = useState({
    name: user.name || "",
    phone: user.phone || "",
    bankCode: user.bankCode || "",
    bankName: user.bankName || "",
    bankAccountNo: user.bankAccountNo || "",
    bankAccountName: user.bankAccountName || "",
  });
  const [savedPreferences, setSavedPreferences] = useState({
    inAppEnabled: notificationPreferences.inAppEnabled,
    emailEnabled: notificationPreferences.emailEnabled,
    smsEnabled: notificationPreferences.smsEnabled,
    pushEnabled: notificationPreferences.pushEnabled,
  });

  const [form, setForm] = useState({
    name: savedProfile.name,
    phone: savedProfile.phone,
    bankCode: savedProfile.bankCode,
    bankName: savedProfile.bankName,
    bankAccountNo: savedProfile.bankAccountNo,
    bankAccountName: savedProfile.bankAccountName,
    inAppEnabled: notificationPreferences.inAppEnabled,
    emailEnabled: notificationPreferences.emailEnabled,
    smsEnabled: notificationPreferences.smsEnabled,
    pushEnabled: notificationPreferences.pushEnabled,
  });

  const [bio, setBio] = useState(
    "Premium domain collector and high-end timepiece dealer. Specializing in secure luxury asset transfers."
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pushSupport, setPushSupport] = useState(false);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");

  const selectedBank = useMemo(
    () => NIGERIAN_BANKS.find((bank) => bank.code === form.bankCode),
    [form.bankCode]
  );

  useEffect(() => {
    if (!supportsDevicePush()) {
      setPushSupport(false);
      setPushPermission("unsupported");
      return;
    }
    setPushSupport(true);
    setPushPermission(Notification.permission);
  }, []);

  const hasBankDraft = Boolean(form.bankCode || form.bankAccountNo);
  const bankDetailsChanged =
    form.bankCode !== savedProfile.bankCode ||
    form.bankAccountNo !== savedProfile.bankAccountNo;

  const bankPreviewName = selectedBank?.name || savedProfile.bankName || "No bank selected";
  const accountPreview = form.bankAccountNo || savedProfile.bankAccountNo || "";
  const maskedAccount = accountPreview
    ? `Checking •••• ${accountPreview.slice(-4)}`
    : "Add account number";

  const ensurePushSubscription = async () => {
    if (!supportsDevicePush()) {
      throw new Error("Push notifications are not supported on this device/browser.");
    }

    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidPublicKey) {
      throw new Error("Push is not configured yet. Contact support.");
    }

    let permission = Notification.permission;
    if (permission !== "granted") {
      permission = await Notification.requestPermission();
      setPushPermission(permission);
    }
    if (permission !== "granted") {
      throw new Error("Notification permission is required to enable device push.");
    }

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
    if (!endpoint || !p256dh || !authKey) {
      throw new Error("Failed to create a valid push subscription.");
    }

    const response = await fetch("/api/users/me/push-subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: {
          p256dh,
          auth: authKey,
        },
        userAgent: navigator.userAgent,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || "Unable to save push subscription.");
    }
  };

  const removePushSubscriptionFromDevice = async () => {
    if (!supportsDevicePush()) return;
    const registration = await navigator.serviceWorker.getRegistration("/sw.js");
    const fallbackRegistration =
      registration || (await navigator.serviceWorker.getRegistration());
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
      if (hasBankDraft && (!form.bankCode || !form.bankAccountNo)) {
        setError("Provide both bank and account number to update payout details.");
        setLoading(false);
        return;
      }

      if (form.pushEnabled) {
        await ensurePushSubscription();
      }

      const profilePayload: Record<string, string | undefined> = {
        name: form.name || undefined,
        phone: form.phone || undefined,
      };

      if (bankDetailsChanged) {
        profilePayload.bankCode = form.bankCode || undefined;
        profilePayload.bankName = selectedBank?.name || form.bankName || undefined;
        profilePayload.bankAccountNo = form.bankAccountNo || undefined;
      }

      const profileResponse = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profilePayload),
      });

      const profileData = await profileResponse.json();
      if (!profileResponse.ok) {
        setError(profileData.error || "Failed to update profile");
        setLoading(false);
        return;
      }

      setSavedProfile({
        name: profileData.user.name || "",
        phone: profileData.user.phone || "",
        bankCode: profileData.user.bankCode || "",
        bankName: profileData.user.bankName || "",
        bankAccountNo: profileData.user.bankAccountNo || "",
        bankAccountName: profileData.user.bankAccountName || "",
      });
      setForm((prev) => ({
        ...prev,
        name: profileData.user.name || "",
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
    } catch (error) {
      setError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-16 md:flex-row">
      <aside className="hidden w-64 space-y-8 md:block">
        <header>
          <h1 className="font-headline text-5xl font-extrabold tracking-tighter text-[#191C18] dark:text-[#EFF2EB] md:text-6xl">
            Settings
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]/75">
            Manage your secure transactions and personal preferences.
          </p>
        </header>

        <nav className="space-y-2">
          <a
            href="#profile"
            className="flex items-center gap-3 rounded-xl bg-[#C8F542] px-4 py-3 font-bold text-[#566E00] transition-colors"
          >
            <User className="h-4 w-4" />
            Profile
          </a>
          <a
            href="#payouts"
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          >
            <Landmark className="h-4 w-4" />
            Payouts
          </a>
          <a
            href="#notifications"
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          >
            <BellRing className="h-4 w-4" />
            Alerts
          </a>
          <a
            href="#security"
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          >
            <Shield className="h-4 w-4" />
            Security
          </a>
        </nav>

        <div className="relative overflow-hidden rounded-3xl bg-[#73FCCF]/35 p-6">
          <div className="relative z-10">
            <p className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#006C52]">
              {KYC_LABEL[user.kycStatus] || "Tier Status"}
            </p>
            <p className="mt-3 text-sm text-[#006C52]/85">
              You have access to high-value escrow limits.
            </p>
            <a href="/dashboard/kyc" className="mt-4 inline-block text-xs font-bold text-[#006C52] underline">
              Manage KYC
            </a>
          </div>
          <Shield className="pointer-events-none absolute -bottom-4 -right-4 h-20 w-20 text-[#006C52]/15" />
        </div>
      </aside>

      <form onSubmit={handleSave} className="flex-1 space-y-16">
        <section id="profile" className="space-y-8">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-headline text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-2xl">
              Profile Information
            </h2>
            <span className="rounded-full bg-[#85FB9A] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#007431]">
              Public Identity
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">Full Name</label>
              <input
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                maxLength={100}
              />
            </div>

            <div className="space-y-2">
              <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">Email Address</label>
              <input
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB]/70 focus:ring-0"
                value={user.email}
                disabled
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">
                Phone Number (Optional)
              </label>
              <input
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="+234 801 234 5678"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">
                Bio / Business Description
              </label>
              <textarea
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div className="rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
              <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">Account Role:</span>{" "}
              {ROLE_LABEL[user.role] || user.role}
            </div>
            <div className="rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] px-5 py-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
              <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">KYC Tier:</span>{" "}
              {KYC_LABEL[user.kycStatus] || user.kycStatus}
            </div>
          </div>
        </section>

        <section id="payouts" className="space-y-8">
          <div className="flex items-center gap-4">
            <h2 className="font-headline text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-2xl">
              Payout Channels
            </h2>
            <div className="h-px flex-1 bg-[#C4C9AF]/35" />
          </div>

          <div className="relative overflow-hidden rounded-[2.5rem] bg-[#F2F4ED] dark:bg-[#0B1227] p-8 md:p-10">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
              <div className="space-y-6 md:col-span-7">
                <div className="space-y-2">
                  <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">
                    Bank Swift/BIC Code
                  </label>
                  <div className="relative">
                    <select
                      className="w-full appearance-none rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 font-mono text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                      value={form.bankCode}
                      onChange={(e) => {
                        const bank = NIGERIAN_BANKS.find((item) => item.code === e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          bankCode: e.target.value,
                          bankName: bank?.name || "",
                          bankAccountName: "",
                        }));
                      }}
                    >
                      <option value="">Select bank code</option>
                      {NIGERIAN_BANKS.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.code} - {bank.name}
                        </option>
                      ))}
                    </select>
                    {selectedBank ? (
                      <div className="pointer-events-none absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-1 text-[#007431]">
                        <span className="text-[10px] font-bold uppercase tracking-widest">Verified</span>
                        <CheckCircle2 className="h-4 w-4" />
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">
                    Account Number (IBAN)
                  </label>
                  <input
                    className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 font-mono text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                    value={form.bankAccountNo}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        bankAccountNo: e.target.value.replace(/\s+/g, ""),
                        bankAccountName: "",
                      }))
                    }
                    placeholder="US0000000000000000"
                  />
                </div>

                <div className="space-y-2">
                  <label className="ml-1 block text-sm font-semibold text-[#444935] dark:text-[#9EA8CC]">
                    Account Name (Resolved)
                  </label>
                  <input
                    className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-5 py-4 text-[#191C18] dark:text-[#EFF2EB]/70 focus:ring-0"
                    value={form.bankAccountName}
                    readOnly
                    placeholder="Saved automatically after verification"
                  />
                </div>
              </div>

              <div className="md:col-span-5 md:flex md:items-center md:justify-end">
                <div className="w-full max-w-xs rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42] p-6 shadow-sm">
                  <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Direct Deposit Preview
                  </p>
                  <div className="mt-4 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#73FCCF]/35 text-[#006C52]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">{bankPreviewName}</p>
                      <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">{maskedAccount}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-[#3ECFA5]" />
                    <span className="font-mono text-xs font-medium text-[#006C52]">Active Connection</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pointer-events-none absolute right-4 top-4 opacity-10">
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <span key={idx} className="h-1 w-1 rounded-full bg-[#191C18]" />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="notifications" className="space-y-8">
          <h2 className="font-headline text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-2xl">
            Notification Preferences
          </h2>

          <div className="space-y-4">
            <ToggleCard
              title="In-app Push"
              description="Real-time alerts for escrow events"
              enabled={form.inAppEnabled}
              onToggle={() =>
                setForm((prev) => ({ ...prev, inAppEnabled: !prev.inAppEnabled }))
              }
              icon={<Smartphone className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />}
            />

            <ToggleCard
              title="Email Digests"
              description="Weekly summaries and legal receipts"
              enabled={form.emailEnabled}
              onToggle={() =>
                setForm((prev) => ({ ...prev, emailEnabled: !prev.emailEnabled }))
              }
              icon={<Mail className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />}
            />

            <ToggleCard
              title="SMS Alerts"
              description="Critical alerts for disputes and payouts"
              enabled={form.smsEnabled}
              onToggle={() => setForm((prev) => ({ ...prev, smsEnabled: !prev.smsEnabled }))}
              icon={<MessageSquare className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />}
            />

            <ToggleCard
              title="Device Push"
              description="Native browser/device notifications on this device"
              enabled={form.pushEnabled}
              onToggle={() => setForm((prev) => ({ ...prev, pushEnabled: !prev.pushEnabled }))}
              icon={<BellRing className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />}
            />
          </div>

          <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
            Device support:{" "}
            <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">
              {pushSupport ? "Supported" : "Not supported"}
            </span>{" "}
            {pushSupport ? `• Permission: ${pushPermission}` : ""}
          </p>
        </section>

        <section id="security" className="space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-2xl">
              Security &amp; Privacy
            </h2>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#BA1A1A]">
              <AlertTriangle className="h-4 w-4" />
              2FA Required
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="flex flex-col justify-between rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8">
              <div>
                <h3 className="text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB] md:text-lg">Authenticator App</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
                  Add an extra layer of protection using Google Authenticator or Authy.
                </p>
              </div>
              <button
                type="button"
                className="mt-8 rounded-2xl bg-[#191C18] py-3 text-sm font-bold text-[#F8FAF3] transition-colors hover:bg-[#191C18]/90"
              >
                Enable 2FA
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8">
              <div>
                <h3 className="text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB] md:text-lg">Change Password</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
                  Update your secure login credentials frequently for safety.
                </p>
              </div>
              <button
                type="button"
                className="mt-8 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
              >
                Update Password
              </button>
            </div>
          </div>
        </section>

        <div className="sticky bottom-8 z-10 flex flex-col items-end gap-3">
          {error ? (
            <div className="w-full rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-4 py-3 text-sm text-[#93000A]">
              {error}
            </div>
          ) : null}

          {success ? (
            <div className="w-full rounded-xl border border-[#007431]/20 bg-[#85FB9A]/35 px-4 py-3 text-sm text-[#007431]">
              {success}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-3 rounded-full bg-[#C8F542] px-10 py-5 font-headline text-lg font-extrabold text-[#566E00] shadow-2xl shadow-[#C8F542]/30 transition-transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-75"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                Save Changes
                <SaveArrow />
              </>
            )}
          </button>
        </div>
      </form>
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
    <div className="flex items-center justify-between gap-4 rounded-2xl bg-white dark:bg-[#111A42] p-6">
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227]">{icon}</div>
        <div>
          <h3 className="font-bold text-[#191C18] dark:text-[#EFF2EB]">{title}</h3>
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">{description}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggle}
        className={`relative h-7 w-12 rounded-full transition-colors ${
          enabled ? "bg-[#C8F542]" : "bg-[#E1E3DD] dark:bg-[#1B2540]"
        }`}
        role="switch"
        aria-checked={enabled}
        aria-label={`Toggle ${title}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
            enabled ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function SaveArrow() {
  return <span className="text-xl leading-none">→</span>;
}

