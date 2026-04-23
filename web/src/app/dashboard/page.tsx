import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminRole } from "@/lib/rbac";
import { formatCurrency, getStatusLabel } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  BadgePlus,
  Bell,
  Gavel,
  Handshake,
  History,
  Laptop,
  Package,
  Search,
  Settings,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";

function statusBadgeStyles(status: string) {
  switch (status) {
    case "DISPUTED":
      return "bg-[#FFDAD6] text-[#93000A]";
    case "AWAITING_PAYMENT":
    case "DELIVERED":
    case "CREATED":
      return "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]";
    default:
      return "bg-[#85FB9A] text-[#007431]";
  }
}

function amountStyles(status: string) {
  if (status === "DISPUTED") return "text-[#BA1A1A]";
  if (status === "AWAITING_PAYMENT" || status === "CREATED") return "text-[#191C18] dark:text-[#EFF2EB]";
  return "text-[#006C52]";
}

function rowVisual(index: number, status: string) {
  if (status === "DISPUTED") {
    return {
      icon: <AlertTriangle className="h-4 w-4" />,
      circle: "bg-[#FFDAD6] text-[#93000A]",
    };
  }

  const presets = [
    { icon: <ShoppingBag className="h-4 w-4" />, circle: "bg-[#73FCCF] text-[#007459]" },
    { icon: <BadgePlus className="h-4 w-4" />, circle: "bg-[#C8F542] text-[#566E00]" },
    { icon: <Laptop className="h-4 w-4" />, circle: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#2E312D]" },
  ];
  return presets[index % presets.length];
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (hasAdminRole(session.user.role)) redirect("/dashboard/admin");

  const userId = session.user.id;
  const [user, recentEscrows, activeCount, disputeCount, pendingActionsCount, fundsHeld, unreadNotifications] =
    await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, role: true },
      }),
      db.escrow.findMany({
        where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
        include: {
          buyer: { select: { name: true, email: true } },
          seller: { select: { name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      db.escrow.count({
        where: {
          OR: [{ buyerId: userId }, { sellerId: userId }],
          status: { in: ["FUNDED", "DELIVERED", "AWAITING_PAYMENT"] },
        },
      }),
      db.escrow.count({
        where: {
          OR: [{ buyerId: userId }, { sellerId: userId }],
          status: "DISPUTED",
        },
      }),
      db.escrow.count({
        where: {
          OR: [{ buyerId: userId }, { sellerId: userId }],
          status: { in: ["AWAITING_PAYMENT", "DELIVERED", "CREATED"] },
        },
      }),
      db.escrow.aggregate({
        where: {
          OR: [{ buyerId: userId }, { sellerId: userId }],
          status: { in: ["FUNDED", "DELIVERED"] },
        },
        _sum: { amount: true },
      }),
      db.notification.count({
        where: { userId, read: false },
      }),
    ]);

  const totalHeld = fundsHeld._sum.amount || BigInt(0);
  const firstName = user?.name?.split(" ")[0] || "there";

  const stats = [
    {
      title: "Active Escrows",
      value: String(activeCount).padStart(2, "0"),
      chip: activeCount > 0 ? `+${Math.max(1, Math.floor(activeCount / 2))} this week` : "No activity",
      chipClass: "bg-[#85FB9A] text-[#007431]",
      icon: <Handshake className="h-12 w-12" />,
    },
    {
      title: "In Dispute",
      value: String(disputeCount).padStart(2, "0"),
      chip: disputeCount > 0 ? "Requires attention" : "No active disputes",
      chipClass: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
      icon: <Gavel className="h-12 w-12" />,
    },
    {
      title: "Pending Actions",
      value: String(pendingActionsCount).padStart(2, "0"),
      chip: pendingActionsCount > 0 ? "Next: Verification" : "All clear",
      chipClass: "bg-[#73FCCF] text-[#007459]",
      icon: <History className="h-12 w-12" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8 md:gap-12">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">
              SureDeal
            </span>
            <div className="hidden items-center gap-8 md:flex">
              <Link
                href="/dashboard"
                className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Escrows
              </Link>
              <Link
                href="/dashboard/disputes"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Disputes
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden items-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 lg:flex">
              <Search className="mr-2 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              <input
                className="w-48 border-none bg-transparent text-sm placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
                placeholder="Search transactions..."
                type="text"
              />
            </div>
            <Link href="/dashboard/notifications" className="relative">
              <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
              {unreadNotifications > 0 ? (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#BA1A1A]" />
              ) : null}
            </Link>
            <Link href="/dashboard/settings">
              <Settings className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
            </Link>
            <Link
              href="/dashboard/settings"
              className="ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-[#0A2442] text-sm font-bold text-white ring-2 ring-[#C8F542]"
            >
              {(firstName[0] || "U").toUpperCase()}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-screen-2xl px-4 py-8 sm:px-6 md:px-8 md:py-10">
        <header className="mb-12 flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="break-words font-headline text-4xl font-extrabold tracking-tighter sm:text-5xl md:text-6xl lg:text-7xl">
              Good Morning, {firstName}
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-[#444935] dark:text-[#9EA8CC] sm:text-lg md:text-xl">
              Your secure ecosystem is performing optimally. There are{" "}
              <span className="font-bold text-[#006C52]">{pendingActionsCount} actions</span> requiring your
              attention today.
            </p>
          </div>
          <Link
            href="/dashboard/escrows/new"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] px-8 py-4 font-headline text-sm font-bold text-[#566E00] transition-all duration-300 hover:shadow-lg active:scale-95 sm:w-auto"
          >
            <BadgePlus className="h-4 w-4" />
            Create Deal
          </Link>
        </header>

        <div className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <div
              key={stat.title}
            className="group relative overflow-hidden rounded-[32px] bg-white dark:bg-[#111A42] p-5 sm:p-8"
          >
              <div className="absolute right-0 top-0 p-4 opacity-10 transition-opacity group-hover:opacity-20">
                {stat.icon}
              </div>
              <p className="mb-2 font-label text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">{stat.title}</p>
              <h2 className="font-ledger text-3xl font-bold sm:text-4xl md:text-5xl">{stat.value}</h2>
              <div className="mt-4 flex items-center gap-2">
                <span className={`rounded-full px-2 py-1 font-ledger text-xs ${stat.chipClass}`}>
                  {stat.chip}
                </span>
              </div>
            </div>
          ))}

          <div className="relative overflow-hidden rounded-[32px] bg-[#C8F542] p-5 sm:p-8">
            <p className="mb-2 font-label text-sm font-bold uppercase tracking-widest text-[#566E00]">
              Total Volume
            </p>
            <h2 className="font-ledger text-3xl font-bold text-[#566E00] sm:text-4xl md:text-5xl">
              {formatCurrency(totalHeld)}
            </h2>
            <div className="mt-4 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#566E00]" />
              <span className="font-ledger text-xs font-bold text-[#566E00]">Securely Managed</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="rounded-[40px] bg-white dark:bg-[#111A42] p-5 sm:p-8 lg:col-span-8">
            <div className="mb-8 flex items-center justify-between gap-4">
              <h3 className="font-headline text-2xl font-bold sm:text-3xl">Recent Escrows</h3>
              <Link
                href="/dashboard/escrows"
                className="inline-flex items-center gap-1 font-label text-sm font-bold text-[#006C52] hover:underline"
              >
                View All <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {recentEscrows.length === 0 ? (
              <div className="rounded-[24px] bg-[#F2F4ED] dark:bg-[#0B1227] p-8 text-center text-[#444935] dark:text-[#9EA8CC]">
                No escrows yet. Create your first deal to start tracking secure transactions.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="hidden grid-cols-4 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 px-4 py-2 font-label text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] md:grid">
                  <div className="col-span-2">Merchant / Transaction</div>
                  <div>Status</div>
                  <div className="text-right">Amount</div>
                </div>

                {recentEscrows.map((escrow, index) => {
                  const visual = rowVisual(index, escrow.status);
                  return (
                    <Link
                      key={escrow.id}
                      href={`/dashboard/escrows/${escrow.id}`}
                      className="flex cursor-pointer flex-col gap-3 rounded-[20px] px-4 py-4 transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] md:grid md:grid-cols-4 md:items-center md:py-6"
                    >
                      <div className="flex items-center gap-4 md:col-span-2">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-full ${visual.circle}`}
                        >
                          {visual.icon}
                        </div>
                        <div>
                          <p className="break-words text-sm font-bold">{escrow.title}</p>
                          <p className="font-ledger text-xs text-[#444935] dark:text-[#9EA8CC]">
                            ID: #{escrow.id.slice(0, 7).toUpperCase()}
                          </p>
                        </div>
                      </div>
                      <div className="md:justify-self-start">
                        <span
                          className={`rounded-full px-3 py-1 font-ledger text-[10px] font-bold uppercase tracking-tight ${statusBadgeStyles(
                            escrow.status
                          )}`}
                        >
                          {getStatusLabel(escrow.status)}
                        </span>
                      </div>
                      <div
                        className={`text-left font-ledger text-2xl font-bold sm:text-3xl md:text-right md:text-[2rem] ${amountStyles(
                          escrow.status
                        )}`}
                      >
                        {formatCurrency(escrow.amount)}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="space-y-8 lg:col-span-4">
            <div className="relative overflow-hidden rounded-[32px] bg-[#2E312D] p-5 sm:p-8 text-[#EFF2EB]">
              <div className="absolute -right-2 -top-2 h-48 w-48 rounded-full bg-[#73FCCF]/20 blur-3xl" />
              <h3 className="font-headline text-2xl font-bold sm:text-3xl">Trust Factor</h3>
              <div className="mb-2 mt-4 flex items-end gap-2">
                <span className="font-ledger text-4xl font-bold sm:text-5xl md:text-6xl">98.4%</span>
                <span className="mb-1 text-sm text-[#69DE81]">Excellent</span>
              </div>
              <div className="mb-6 h-2 w-full overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]/20">
                <div className="h-full w-[98%] bg-[#C8F542]" />
              </div>
              <p className="font-label text-xs leading-relaxed text-[#EFF2EB]/70">
                Your account&apos;s healthy transaction history increases your withdrawal speed and
                limits.
              </p>
            </div>

            <div className="rounded-[32px] bg-[#EDEFE8] dark:bg-[#111A42] p-5 sm:p-8">
              <h3 className="mb-6 font-headline text-2xl font-bold sm:text-3xl">Quick Actions</h3>
              <div className="flex flex-col gap-3">
                <Link
                  href="/dashboard/escrows/new"
                  className="group flex items-center justify-between rounded-[20px] bg-white dark:bg-[#111A42] p-4 transition-transform hover:translate-x-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C8F542]/20 text-[#4F6600]">
                      <BadgePlus className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-bold">Create Escrow</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#747963] dark:text-[#8B97B5] opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
                <Link
                  href="/dashboard/transactions"
                  className="group flex items-center justify-between rounded-[20px] bg-white dark:bg-[#111A42] p-4 transition-transform hover:translate-x-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#73FCCF]/20 text-[#006C52]">
                      <History className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-bold">View Transactions</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#747963] dark:text-[#8B97B5] opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
                <Link
                  href="/dashboard/disputes"
                  className="group flex items-center justify-between rounded-[20px] bg-white dark:bg-[#111A42] p-4 transition-transform hover:translate-x-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFDAD6]/20 text-[#BA1A1A]">
                      <Gavel className="h-5 w-5" />
                    </div>
                    <span className="text-sm font-bold">Open Disputes</span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#747963] dark:text-[#8B97B5] opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </div>
            </div>

            <div className="group relative h-48 cursor-pointer overflow-hidden rounded-[32px]">
              <img
                alt="Stablecoin Settlements"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuB5Fl3diI67VOrOG-txHUo8_8MrHquTuQOT_foJqoQ7VkHLHoMeBDgKlTqLFMij_6IMbLrcxash_XlKbxHWVf8LJxv-1cP_lD-T3DfzK5oqDWgFdEwIDoi0N3IkvYv8_qjkGbMiDmdYxol57S47crfE88_ctN7oKBxPSfqX8xgYxsU69a_ah0fGwxfSYMBrleRmDzA_wL-F4VjQLOzNWPBO8E1fADv42vRlgTybSfsTxwg-54gFk_1IJoyh-6uWsEMgY4AIguBgDmc"
              />
              <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#191C18]/90 to-transparent p-6">
                <p className="mb-1 font-label text-xs font-bold uppercase tracking-widest text-[#C8F542]">
                  New Feature
                </p>
                <h4 className="font-headline text-2xl font-bold text-white sm:text-3xl">
                  Stablecoin Settlements
                </h4>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/70 px-6 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl md:hidden">
        <Link
          href="/dashboard"
          className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Package className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Settings className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


