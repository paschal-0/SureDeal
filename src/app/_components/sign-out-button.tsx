"use client";

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { LogOut, Loader2 } from "lucide-react";

export function SignOutButton() {
  const pathname = usePathname();
  const [isLoading, setIsLoading] = useState(false);

  const shouldShow = useMemo(() => {
    if (!pathname) return false;
    return pathname.startsWith("/dashboard") || pathname.startsWith("/escrow");
  }, [pathname]);

  if (!shouldShow) return null;

  return (
    <button
      type="button"
      onClick={async () => {
        if (isLoading) return;
        setIsLoading(true);
        await signOut({ callbackUrl: "/auth/login" });
      }}
      className="fixed bottom-6 right-20 z-[100] inline-flex items-center gap-2 rounded-full border border-[#C4C9AF]/40 bg-white/90 px-4 py-2 text-xs font-bold text-[#191C18] shadow-md backdrop-blur transition-colors hover:bg-white dark:border-[#2A3550]/50 dark:bg-[#0B1227]/90 dark:text-[#EFF2EB] dark:hover:bg-[#111A42]"
      aria-label="Sign out"
      title="Sign out"
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <LogOut className="h-4 w-4" />
      )}
      {isLoading ? "Signing out..." : "Sign out"}
    </button>
  );
}
