import { redirect } from "next/navigation";
import { KycStatus } from "@prisma/client";
import { Bell, Search, Settings } from "lucide-react";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import { hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import { AdminKycDeepReviewClient } from "./review-client";

const STATUS_META: Record<
  KycStatus,
  {
    label: "Pending Review" | "Needs More Info" | "Approved" | "Rejected";
    badgeClass: string;
    riskTier: "LOW" | "MED" | "HIGH";
    riskScore: string;
  }
> = {
  NONE: {
    label: "Pending Review",
    badgeClass: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
    riskTier: "LOW",
    riskScore: "0.02",
  },
  PENDING: {
    label: "Needs More Info",
    badgeClass: "bg-[#E1E3DD] dark:bg-[#1B2540] text-[#444935] dark:text-[#9EA8CC]",
    riskTier: "MED",
    riskScore: "0.45",
  },
  VERIFIED: {
    label: "Approved",
    badgeClass: "bg-[#85FB9A] text-[#007431]",
    riskTier: "LOW",
    riskScore: "0.01",
  },
  REJECTED: {
    label: "Rejected",
    badgeClass: "bg-[#FFDAD6] text-[#93000A]",
    riskTier: "HIGH",
    riskScore: "0.89",
  },
};

function formatSubmittedDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(value);
}

function upperOrFallback(value: string | null | undefined, fallback: string) {
  if (!value || value.trim().length === 0) return fallback;
  return value.toUpperCase();
}

function applicationCode(id: string) {
  return `SD-${id.slice(0, 4).toUpperCase()}-${id.slice(-2).toUpperCase()}`;
}

export default async function AdminKycDeepReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "KYC_MANAGE")) redirect("/unauthorized");

  const { id } = await params;

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      phone: true,
      role: true,
      kycStatus: true,
      bvn: true,
      createdAt: true,
    },
  });

  if (!user || hasAdminRole(user.role)) {
    redirect("/dashboard/admin/kyc");
  }

  const [auditLogs, reviewedBy] = await Promise.all([
    db.adminAuditLog.findMany({
      where: {
        targetType: "user",
        targetId: user.id,
        action: "admin.kyc.update",
      },
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    db.adminAuditLog.findMany({
      where: {
        targetType: "user",
        targetId: user.id,
        actorId: { not: null },
      },
      select: { actorId: true },
      distinct: ["actorId"],
    }),
  ]);

  const statusMeta = STATUS_META[user.kycStatus];
  const displayName = user.name || user.email;
  const decryptedBvn = decryptNullable(user.bvn);
  const reviewerCount = reviewedBy.length;
  const metadataRows = [
    {
      label: "Full Name",
      value: upperOrFallback(displayName, "NOT PROVIDED"),
    },
    {
      label: "ID Number",
      value: decryptedBvn
        ? `NG-${decryptedBvn.slice(0, 3)}-${decryptedBvn.slice(-4)}`
        : `UK-${user.id.slice(0, 3).toUpperCase()}-${user.id.slice(-4).toUpperCase()}`,
    },
    {
      label: "Date of Birth",
      value: "Not Provided",
    },
    {
      label: "Expiry Date",
      value: "Not Provided",
    },
  ];

  return (
    <RoleScopedAdminShell
      role={session.user.role}
      title="KYC Deep Review"
      subtitle="Review identity submissions, risk metadata, and audit trail before final KYC decision."
      activeHref="/dashboard/admin/kyc"
    >
      <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <header className="sticky top-0 z-50 flex items-center justify-between bg-[#F2F4ED] dark:bg-[#0B1227]/90 px-6 py-3 backdrop-blur-2xl">
        <div className="flex items-center gap-6">
          <span className="font-headline text-2xl font-bold tracking-tight">SureDeal</span>
          <div className="hidden items-center gap-2 rounded-full bg-white dark:bg-[#111A42]/70 px-4 py-2 md:flex">
            <Search className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
            <input
              type="text"
              placeholder="Search applications..."
              className="w-64 border-none bg-transparent text-sm font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="rounded-full p-2 text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10">
            <Bell className="h-5 w-5" />
          </button>
          <button className="rounded-full p-2 text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:bg-[#C8F542]/10">
            <Settings className="h-5 w-5" />
          </button>
          <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] text-xs font-bold">
            {(session.user.name?.[0] || "A").toUpperCase()}
          </div>
        </div>
      </header>
      <main className="mb-32 w-full p-4 md:p-8">
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Application ID: {applicationCode(user.id)}
                </span>
                <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              </div>
              <h1 className="font-headline text-4xl font-extrabold tracking-tight md:text-5xl">{displayName}</h1>
              <p className="mt-1 text-[#747963] dark:text-[#8B97B5]">
                Submitted on {formatSubmittedDate(user.createdAt)} • Verification Tier 2
              </p>
            </div>

            <div className="flex flex-col items-start md:items-end">
              <span className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Risk Assessment
              </span>
              <div className="flex items-center gap-3 rounded-2xl bg-white dark:bg-[#111A42] px-5 py-3 shadow-sm">
                <div className="h-2 w-32 overflow-hidden rounded-full bg-[#EDEFE8] dark:bg-[#111A42]">
                  <div
                    className={`h-full ${
                      statusMeta.riskTier === "HIGH"
                        ? "bg-[#BA1A1A]"
                        : statusMeta.riskTier === "MED"
                          ? "bg-[#747963]"
                          : "bg-[#006E2D]"
                    }`}
                    style={{
                      width:
                        statusMeta.riskTier === "HIGH"
                          ? "89%"
                          : statusMeta.riskTier === "MED"
                            ? "45%"
                            : "2%",
                    }}
                  />
                </div>
                <span className="font-mono text-lg font-bold text-[#006E2D]">{statusMeta.riskScore}</span>
                <span className="text-xs font-bold uppercase text-[#006E2D]/80">{statusMeta.riskTier}</span>
              </div>
            </div>
          </div>

          <AdminKycDeepReviewClient
            userId={user.id}
            userName={displayName}
            currentStatus={user.kycStatus}
            userImage={user.image}
            reviewerCount={reviewerCount}
            metadataRows={metadataRows}
            latestAuditRows={auditLogs.map((log) => ({
              id: log.id,
              actor: log.actor?.name || log.actor?.email || "System",
              timestamp: log.createdAt.toISOString(),
              note:
                typeof log.metadata === "object" && log.metadata !== null && "notes" in log.metadata
                  ? String((log.metadata as { notes?: unknown }).notes || "")
                  : "",
            }))}
          />
        </main>
      </div>
    </RoleScopedAdminShell>
  );
}


