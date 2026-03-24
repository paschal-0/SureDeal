import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ArrowLeft, ShieldCheck, UserCheck } from "lucide-react";
import { AdminKycActions } from "./actions-client";

export default async function AdminKycQueuePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const users = await db.user.findMany({
    where: {
      role: { not: "ADMIN" },
      kycStatus: { in: ["NONE", "PENDING", "REJECTED"] },
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      kycStatus: true,
      createdAt: true,
    },
    orderBy: [{ kycStatus: "asc" }, { createdAt: "asc" }],
  });

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-sd-primary-light" />
              Admin KYC Queue
            </h1>
            <p className="text-sd-text-muted text-sm mt-1">
              Review users before high-value escrow access
            </p>
          </div>
          <Link
            href="/dashboard/admin/disputes"
            className="text-sd-primary-light text-sm hover:underline"
          >
            Go to dispute queue
          </Link>
          <Link
            href="/dashboard/admin/audit"
            className="text-sd-primary-light text-sm hover:underline"
          >
            Go to audit trail
          </Link>
          <Link
            href="/dashboard/admin/finance"
            className="text-sd-primary-light text-sm hover:underline"
          >
            Go to finance exceptions
          </Link>
        </div>

        {users.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <UserCheck className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No pending KYC reviews</p>
            <p className="text-sd-text-muted text-sm">
              All user KYC records are currently resolved.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {users.map((user) => (
              <div key={user.id} className="glass-card p-6">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                        {user.kycStatus}
                      </span>
                      <span className="text-xs text-sd-text-muted">
                        Joined {new Date(user.createdAt).toLocaleString("en-NG")}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold">{user.name || "Unnamed User"}</h2>
                    <p className="text-sd-text-muted text-sm mt-1">{user.email}</p>
                    {user.phone && (
                      <p className="text-sd-text-muted text-sm mt-1">{user.phone}</p>
                    )}
                  </div>
                  <div className="w-full lg:w-[340px]">
                    <AdminKycActions userId={user.id} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
