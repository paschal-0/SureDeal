import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ArrowLeft, Settings } from "lucide-react";
import { SettingsForm } from "./form-client";

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      phone: true,
      role: true,
      kycStatus: true,
      bankName: true,
      bankCode: true,
      bankAccountNo: true,
      bankAccountName: true,
    },
  });

  const notificationPreferences = await db.notificationPreference.findUnique({
    where: { userId: session.user.id },
    select: {
      inAppEnabled: true,
      emailEnabled: true,
      smsEnabled: true,
    },
  });

  if (!user) redirect("/auth/login");

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-4xl mx-auto">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="mb-6">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Settings className="w-6 h-6 text-sd-primary-light" />
            Settings
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Manage your profile details and payout information
          </p>
        </div>

        <SettingsForm
          user={user}
          notificationPreferences={
            notificationPreferences ?? {
              inAppEnabled: true,
              emailEnabled: true,
              smsEnabled: false,
            }
          }
        />
      </div>
    </div>
  );
}
