import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import {
    Shield,
    Plus,
    ArrowUpRight,
    ArrowDownLeft,
    Clock,
    AlertTriangle,
    CheckCircle2,
    Banknote,
    Package,
    LogOut,
    User,
    LayoutDashboard,
    ShieldCheck,
    ClipboardList,
    Receipt,
    Activity,
    Wallet,
    Bell,
} from "lucide-react";
import { db } from "@/lib/db";
import { formatCurrency, getStatusColor, getStatusLabel } from "@/lib/utils";

export default async function DashboardPage() {
    const session = await auth();
    if (!session?.user?.id) redirect("/auth/login");

    const userId = session.user.id;

    // Fetch dashboard data in parallel
    const [
        user,
        buyerEscrows,
        sellerEscrows,
        recentEscrows,
        stats,
        recentNotifications,
        unreadNotifications,
    ] = await Promise.all([
        db.user.findUnique({ where: { id: userId } }),
        db.escrow.count({ where: { buyerId: userId } }),
        db.escrow.count({ where: { sellerId: userId } }),
        db.escrow.findMany({
            where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
            include: {
                buyer: { select: { name: true, email: true } },
                seller: { select: { name: true, email: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 5,
        }),
        Promise.all([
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
                    status: { in: ["COMPLETED", "SETTLED"] },
                },
            }),
            db.escrow.aggregate({
                where: {
                    OR: [{ buyerId: userId }, { sellerId: userId }],
                    status: { in: ["FUNDED", "DELIVERED"] },
                },
                _sum: { amount: true },
            }),
        ]),
        db.notification.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: 5,
        }),
        db.notification.count({
            where: { userId, read: false },
        }),
    ]);

    const [activeCount, disputeCount, completedCount, fundsHeld] = stats;
    const totalHeld = fundsHeld._sum.amount || BigInt(0);
    const isAdmin = user?.role === "ADMIN";

    const navItems = [
        { href: "/dashboard", icon: <LayoutDashboard className="w-4 h-4" />, label: "Dashboard", active: true },
        { href: "/dashboard/escrows", icon: <Package className="w-4 h-4" />, label: "My Escrows" },
        { href: "/dashboard/escrows/new", icon: <Plus className="w-4 h-4" />, label: "New Escrow" },
        { href: "/dashboard/transactions", icon: <Receipt className="w-4 h-4" />, label: "Transactions" },
        { href: "/dashboard/notifications", icon: <Bell className="w-4 h-4" />, label: "Notifications" },
        { href: "/dashboard/disputes", icon: <AlertTriangle className="w-4 h-4" />, label: "Disputes" },
        { href: "/dashboard/settings", icon: <User className="w-4 h-4" />, label: "Settings" },
        ...(isAdmin
            ? [
                { href: "/dashboard/admin/disputes", icon: <ShieldCheck className="w-4 h-4" />, label: "Disputes" },
                { href: "/dashboard/admin/kyc", icon: <ShieldCheck className="w-4 h-4" />, label: "KYC Queue" },
                { href: "/dashboard/admin/operations", icon: <Activity className="w-4 h-4" />, label: "Operations" },
                { href: "/dashboard/admin/finance", icon: <Wallet className="w-4 h-4" />, label: "Finance" },
                { href: "/dashboard/admin/audit", icon: <ClipboardList className="w-4 h-4" />, label: "Audit Trail" },
              ]
            : []),
    ];

    return (
        <div className="min-h-screen bg-sd-bg-dark">
            {/* Sidebar Nav */}
            <aside className="fixed left-0 top-0 bottom-0 w-64 bg-sd-bg-card border-r border-sd-border p-6 hidden lg:flex flex-col z-40">
                <Link href="/" className="flex items-center gap-2 mb-10">
                    <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
                        <Shield className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-lg font-bold">SureDeal</span>
                </Link>

                <nav className="flex-1 space-y-1">
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm transition-all ${item.active
                                    ? "bg-sd-primary/10 text-sd-primary-light border border-sd-primary/20"
                                    : "text-sd-text-muted hover:text-sd-text hover:bg-sd-bg-card-hover"
                                }`}
                        >
                            {item.icon}
                            {item.label}
                        </Link>
                    ))}
                </nav>

                <div className="pt-4 border-t border-sd-border">
                    <div className="flex items-center gap-3 mb-3">
                        <div className="w-9 h-9 rounded-full bg-sd-primary/20 flex items-center justify-center text-sd-primary-light text-sm font-medium">
                            {user?.name?.charAt(0) || "U"}
                        </div>
                        <div className="overflow-hidden">
                            <p className="text-sm font-medium truncate">{user?.name || "User"}</p>
                            <p className="text-xs text-sd-text-muted truncate">{user?.email}</p>
                        </div>
                    </div>
                    <Link
                        href="/api/auth/signout"
                        className="flex items-center gap-2 text-sm text-sd-text-muted hover:text-sd-danger transition-colors"
                    >
                        <LogOut className="w-4 h-4" />
                        Sign out
                    </Link>
                </div>
            </aside>

            {/* Main Content */}
            <main className="lg:ml-64 p-6 lg:p-10">
                {/* Mobile Header */}
                <div className="lg:hidden flex items-center justify-between mb-6">
                    <Link href="/" className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
                            <Shield className="w-4 h-4 text-white" />
                        </div>
                        <span className="font-bold">SureDeal</span>
                    </Link>
                </div>

                {/* Greeting */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-2xl font-bold">
                            Welcome back, {user?.name?.split(" ")[0] || "there"} 👋
                        </h1>
                        <p className="text-sd-text-muted mt-1">
                            Here&apos;s an overview of your escrow activity
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Link href="/dashboard/notifications" className="btn-secondary text-sm">
                            <Bell className="w-4 h-4" /> Notifications
                        </Link>
                        <Link href="/dashboard/transactions" className="btn-secondary text-sm">
                            <Receipt className="w-4 h-4" /> Transactions
                        </Link>
                        <Link href="/dashboard/escrows/new" className="btn-primary text-sm">
                            <Plus className="w-4 h-4" /> New Escrow
                        </Link>
                    </div>
                </div>

                {/* Stats Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    {[
                        {
                            icon: <Clock className="w-5 h-5" />,
                            label: "Active Deals",
                            value: activeCount,
                            color: "text-blue-400",
                            bg: "bg-blue-500/10",
                        },
                        {
                            icon: <Banknote className="w-5 h-5" />,
                            label: "Funds Held",
                            value: formatCurrency(totalHeld),
                            color: "text-sd-primary-light",
                            bg: "bg-sd-primary/10",
                        },
                        {
                            icon: <CheckCircle2 className="w-5 h-5" />,
                            label: "Completed",
                            value: completedCount,
                            color: "text-sd-success",
                            bg: "bg-emerald-500/10",
                        },
                        {
                            icon: <AlertTriangle className="w-5 h-5" />,
                            label: "Disputes",
                            value: disputeCount,
                            color: "text-sd-warning",
                            bg: "bg-amber-500/10",
                        },
                    ].map((stat, i) => (
                        <div key={i} className="glass-card p-5">
                            <div className={`w-10 h-10 rounded-lg ${stat.bg} flex items-center justify-center ${stat.color} mb-3`}>
                                {stat.icon}
                            </div>
                            <p className="text-2xl font-bold">{stat.value}</p>
                            <p className="text-sd-text-muted text-sm mt-1">{stat.label}</p>
                        </div>
                    ))}
                </div>

                {/* Quick Stats Row */}
                <div className="grid grid-cols-2 gap-4 mb-8">
                    <div className="glass-card p-5 flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400">
                            <ArrowUpRight className="w-5 h-5" />
                        </div>
                        <div>
                            <p className="text-lg font-bold">{buyerEscrows}</p>
                            <p className="text-sd-text-muted text-sm">As Buyer</p>
                        </div>
                    </div>
                    <div className="glass-card p-5 flex items-center gap-4">
                        <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                            <ArrowDownLeft className="w-5 h-5" />
                        </div>
                        <div>
                            <p className="text-lg font-bold">{sellerEscrows}</p>
                            <p className="text-sd-text-muted text-sm">As Seller</p>
                        </div>
                    </div>
                </div>

                {/* Notifications */}
                <div className="glass-card overflow-hidden mb-8">
                    <div className="p-5 border-b border-sd-border flex items-center justify-between">
                        <h2 className="text-lg font-semibold">Notifications</h2>
                        <span className="text-xs px-2 py-1 rounded-full bg-sd-primary/10 text-sd-primary-light">
                            {unreadNotifications} unread
                        </span>
                    </div>

                    {recentNotifications.length === 0 ? (
                        <div className="p-5 text-sm text-sd-text-muted">
                            No notifications yet.
                        </div>
                    ) : (
                        <div className="divide-y divide-sd-border">
                            {recentNotifications.map((notification) => (
                                <div key={notification.id} className="p-4 sm:p-5">
                                    <div className="flex items-center justify-between gap-3">
                                        <p className="text-sm font-medium">{notification.title}</p>
                                        {!notification.read && (
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
                                                New
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-sd-text-muted mt-1">{notification.message}</p>
                                    <p className="text-[11px] text-sd-text-muted/80 mt-2">
                                        {new Intl.DateTimeFormat("en-NG", {
                                            dateStyle: "medium",
                                            timeStyle: "short",
                                        }).format(notification.createdAt)}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Recent Escrows */}
                <div className="glass-card overflow-hidden">
                    <div className="p-5 border-b border-sd-border flex items-center justify-between">
                        <h2 className="text-lg font-semibold">Recent Escrows</h2>
                        <Link
                            href="/dashboard/escrows"
                            className="text-sd-primary-light text-sm hover:underline"
                        >
                            View all
                        </Link>
                    </div>

                    {recentEscrows.length === 0 ? (
                        <div className="p-12 text-center">
                            <Package className="w-12 h-12 text-sd-text-muted/30 mx-auto mb-4" />
                            <p className="text-sd-text-muted mb-2">No escrows yet</p>
                            <Link href="/dashboard/escrows/new" className="text-sd-primary-light text-sm hover:underline">
                                Create your first escrow →
                            </Link>
                        </div>
                    ) : (
                        <div className="divide-y divide-sd-border">
                            {recentEscrows.map((escrow) => {
                                const isBuyer = escrow.buyerId === userId;
                                return (
                                    <Link
                                        key={escrow.id}
                                        href={`/dashboard/escrows/${escrow.id}`}
                                        className="flex items-center justify-between p-5 hover:bg-sd-bg-card-hover transition-colors"
                                    >
                                        <div className="flex items-center gap-4">
                                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${isBuyer ? "bg-blue-500/10 text-blue-400" : "bg-emerald-500/10 text-emerald-400"
                                                }`}>
                                                {isBuyer ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                                            </div>
                                            <div>
                                                <p className="font-medium text-sm">{escrow.title}</p>
                                                <p className="text-sd-text-muted text-xs mt-0.5">
                                                    {isBuyer ? `To: ${escrow.seller.name || escrow.seller.email}` : `From: ${escrow.buyer.name || escrow.buyer.email}`}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-semibold text-sm">
                                                {formatCurrency(escrow.amount)}
                                            </p>
                                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium mt-1 ${getStatusColor(escrow.status)}`}>
                                                {getStatusLabel(escrow.status)}
                                            </span>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}
