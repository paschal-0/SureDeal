import Link from "next/link";

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const error = params.error || "Authentication failed";

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-6 py-20">
      <div className="rounded-3xl border border-[#C4C9AF] bg-white p-8 shadow-sm dark:border-[#2A3550]/20 dark:bg-[#111A42]">
        <h1 className="text-3xl font-black tracking-tight">Sign-in Error</h1>
        <p className="mt-3 text-sm text-[#444935] dark:text-[#9EA8CC]">
          We could not complete your authentication request.
        </p>
        <p className="mt-4 rounded-xl bg-[#F2F4ED] p-3 font-mono text-xs dark:bg-[#0B1227]">
          {error}
        </p>
        <div className="mt-6 flex gap-3">
          <Link href="/auth/login" className="rounded-full bg-[#C8F542] px-5 py-2 text-sm font-bold text-[#566E00]">
            Back to Login
          </Link>
          <Link href="/help" className="rounded-full border border-[#C4C9AF] px-5 py-2 text-sm font-bold">
            Get Help
          </Link>
        </div>
      </div>
    </main>
  );
}
