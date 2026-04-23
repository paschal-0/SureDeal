import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getAdminDashboardPath, getRoleScopedAdminNav } from "@/lib/admin-dashboard";

function normalizeValue(value: string) {
  return value.trim().toLowerCase();
}

export default async function AdminDashboardRoleRouterPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const params = await searchParams;
  const target = getAdminDashboardPath(session.user.role);
  if (!target) redirect("/unauthorized");

  const query = normalizeValue(params.q || "");
  if (query.length > 0) {
    const navItems = getRoleScopedAdminNav(session.user.role).flatMap((group) => group.items);
    const matched = navItems.find((item) => {
      const label = normalizeValue(item.label);
      const href = normalizeValue(item.href);
      return label.includes(query) || query.includes(label) || href.includes(query);
    });
    if (matched) {
      redirect(matched.href);
    }
  }

  redirect(target);
}
