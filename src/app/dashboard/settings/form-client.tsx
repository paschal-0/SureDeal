"use client";

import { useMemo, useState } from "react";
import { Bell, Loader2, Save, User } from "lucide-react";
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
  };
}

export function SettingsForm({
  user,
  notificationPreferences,
}: SettingsFormProps) {
  const [savedProfile, setSavedProfile] = useState({
    name: user.name || "",
    phone: user.phone || "",
    bankCode: user.bankCode || "",
    bankName: user.bankName || "",
    bankAccountNo: user.bankAccountNo || "",
    bankAccountName: user.bankAccountName || "",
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
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedBank = useMemo(
    () => NIGERIAN_BANKS.find((bank) => bank.code === form.bankCode),
    [form.bankCode]
  );
  const hasBankDraft = Boolean(form.bankCode || form.bankAccountNo);
  const bankDetailsChanged =
    form.bankCode !== savedProfile.bankCode ||
    form.bankAccountNo !== savedProfile.bankAccountNo;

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

      const profilePayload: Record<string, string | undefined> = {
        name: form.name || undefined,
        phone: form.phone || undefined,
      };

      if (bankDetailsChanged) {
        profilePayload.bankCode = form.bankCode || undefined;
        profilePayload.bankName =
          selectedBank?.name || form.bankName || undefined;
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

      const preferencesResponse = await fetch(
        "/api/users/me/notification-preferences",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inAppEnabled: form.inAppEnabled,
            emailEnabled: form.emailEnabled,
            smsEnabled: form.smsEnabled,
          }),
        }
      );

      const preferencesData = await preferencesResponse.json();
      if (!preferencesResponse.ok) {
        setError(preferencesData.error || "Failed to update notification preferences");
        setLoading(false);
        return;
      }

      setSuccess("Settings updated successfully.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="glass-card p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <User className="w-5 h-5 text-sd-primary-light" />
          Profile
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Full Name</label>
            <input
              className="input-field"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              maxLength={100}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Email</label>
            <input className="input-field opacity-70" value={user.email} disabled />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Phone Number</label>
            <input
              className="input-field"
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              placeholder="08012345678"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Role</label>
            <input className="input-field opacity-70" value={user.role} disabled />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium mb-2">KYC Status</label>
            <input className="input-field opacity-70" value={user.kycStatus} disabled />
          </div>
        </div>
      </div>

      <div className="glass-card p-6">
        <h2 className="text-lg font-semibold mb-4">Payout Bank Details</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Bank</label>
            <select
              className="input-field"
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
              <option value="">Select bank</option>
              {NIGERIAN_BANKS.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Bank Code</label>
            <input
              className="input-field opacity-80"
              value={selectedBank?.code || form.bankCode}
              onChange={(e) => {
                const bank = NIGERIAN_BANKS.find((item) => item.code === e.target.value);
                setForm((prev) => ({
                  ...prev,
                  bankCode: e.target.value,
                  bankName: bank?.name || prev.bankName,
                  bankAccountName: "",
                }));
              }}
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Account Number</label>
            <input
              className="input-field"
              value={form.bankAccountNo}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  bankAccountNo: e.target.value,
                  bankAccountName: "",
                }))
              }
              placeholder="0123456789"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Account Name</label>
            <input
              className="input-field opacity-80"
              value={form.bankAccountName}
              readOnly
              placeholder="Auto-resolved after verification"
            />
            <p className="text-xs text-sd-text-muted mt-1">
              Automatically resolved from your bank provider when details are saved.
            </p>
          </div>
        </div>
      </div>

      <div className="glass-card p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Bell className="w-5 h-5 text-sd-primary-light" />
          Notification Preferences
        </h2>
        <div className="space-y-3">
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">In-app notifications</span>
            <input
              type="checkbox"
              checked={form.inAppEnabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, inAppEnabled: e.target.checked }))
              }
              className="w-4 h-4 accent-sd-primary-light"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">Email notifications</span>
            <input
              type="checkbox"
              checked={form.emailEnabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, emailEnabled: e.target.checked }))
              }
              className="w-4 h-4 accent-sd-primary-light"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">SMS notifications (critical events)</span>
            <input
              type="checkbox"
              checked={form.smsEnabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, smsEnabled: e.target.checked }))
              }
              className="w-4 h-4 accent-sd-primary-light"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm">
          {success}
        </div>
      )}

      <button type="submit" disabled={loading} className="btn-primary">
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <>
            <Save className="w-4 h-4" /> Save Changes
          </>
        )}
      </button>
    </form>
  );
}
