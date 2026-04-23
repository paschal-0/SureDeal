import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { hasAdminRole } from "@/lib/rbac";

export default async function NewEscrowLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/auth/login");
  }

  if (hasAdminRole(session.user.role)) {
    redirect("/dashboard/escrows");
  }

  return <>{children}</>;
}
