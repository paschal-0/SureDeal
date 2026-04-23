"use client";

import Link from "next/link";
import { AlertTriangle, Clock3 } from "lucide-react";

interface SessionExpiredInterruptProps {
  returnHref?: string;
  signInHref?: string;
}

export function SessionExpiredInterrupt({
  returnHref = "/dashboard",
  signInHref = "/auth/login",
}: SessionExpiredInterruptProps) {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="rounded-[28px] border border-[#F59E0B]/20 bg-white dark:bg-[#111A42] p-8 shadow-[0_18px_52px_rgba(25,28,24,0.07)] md:p-10">
        <div className="mb-6 flex justify-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#FFF7E6]">
            <Clock3 className="h-10 w-10 text-[#B45309]" />
          </div>
        </div>

        <div className="space-y-3 text-center">
          <h1 className="font-headline text-3xl font-extrabold tracking-tight text-[#191C18] dark:text-[#EFF2EB] md:text-4xl">
            Session Expired
          </h1>
          <p className="mx-auto max-w-md text-[#444935] dark:text-[#9EA8CC]">
            Your session timed out for security reasons. Sign in again to continue where you left off.
          </p>
        </div>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href={signInHref}
            className="inline-flex items-center justify-center rounded-full bg-[#C8F542] px-8 py-3 text-sm font-bold text-[#566E00] transition-colors hover:bg-[#BBDD2E]"
          >
            Sign In Again
          </Link>
          <Link
            href={returnHref}
            className="inline-flex items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-8 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
          >
            Return to Allowed Area
          </Link>
        </div>

        <div className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFF7E6] px-3 py-2 text-xs text-[#92400E]">
          <AlertTriangle className="h-4 w-4" />
          Re-authentication required to access protected views.
        </div>
      </div>
    </div>
  );
}


