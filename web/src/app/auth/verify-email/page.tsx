import Link from "next/link";
import { ShieldCheck, ShieldX } from "lucide-react";
import { verifyEmailToken } from "@/lib/auth-tokens";
import { VerifyEmailClient } from "./verify-email-client";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; token?: string; registered?: string }>;
}) {
  const { email, token, registered } = await searchParams;

  if (email && token) {
    const verified = await verifyEmailToken(email, token);

    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8FAF3] dark:bg-[#050813] p-6 text-[#191C18] dark:text-[#EFF2EB]">
        <div className="pointer-events-none absolute inset-0 opacity-10 [background:radial-gradient(circle_at_top_right,#C8F542_0%,transparent_40%),radial-gradient(circle_at_bottom_left,#73FCCF_0%,transparent_40%)]" />
        <div className="relative w-full max-w-md text-center">
          <div className="mb-8">
            <Link href="/" className="inline-flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C8F542]">
                <ShieldCheck className="h-5 w-5 text-[#566E00]" />
              </div>
              <span className="font-headline text-2xl font-black uppercase tracking-tighter">
                SureDeal
              </span>
            </Link>
          </div>

          <div className="rounded-[32px] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8 shadow-[0_24px_60px_-20px_rgba(25,28,24,0.08)]">
            {verified ? (
              <>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#73FCCF]/30">
                  <ShieldCheck className="h-6 w-6 text-[#007459]" />
                </div>
                <h1 className="mb-2 font-headline text-4xl font-bold">Email verified</h1>
                <p className="mb-6 text-[#444935] dark:text-[#9EA8CC]">
                  Your account is now verified. Continue to sign in.
                </p>
                <Link
                  href="/auth/login?verified=true"
                  className="inline-flex w-full items-center justify-center rounded-full bg-[#C8F542] py-4 font-headline text-lg font-bold text-[#566E00] transition-colors hover:bg-[#B8E539]"
                >
                  Go to Sign In
                </Link>
              </>
            ) : (
              <>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FFDAD6]">
                  <ShieldX className="h-6 w-6 text-[#93000A]" />
                </div>
                <h1 className="mb-2 font-headline text-4xl font-bold">Verification failed</h1>
                <p className="mb-6 text-[#444935] dark:text-[#9EA8CC]">
                  This link is invalid or has expired. Use email OTP verification instead.
                </p>
                <Link
                  href={`/auth/verify-email${email ? `?email=${encodeURIComponent(email)}` : ""}`}
                  className="inline-flex w-full items-center justify-center rounded-full bg-[#EDEFE8] dark:bg-[#111A42] py-4 font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E1E3DD] dark:bg-[#1B2540]"
                >
                  Verify With OTP
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <VerifyEmailClient
      initialEmail={email || ""}
      registered={registered === "true"}
    />
  );
}

