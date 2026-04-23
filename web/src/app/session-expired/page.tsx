import { SessionExpiredInterrupt } from "@/app/_components/session-expired-interrupt";

export default async function SessionExpiredPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = params.next && params.next.startsWith("/") ? params.next : "/dashboard";
  const signInHref = `/auth/login?callbackUrl=${encodeURIComponent(next)}`;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F8FAF3] dark:bg-[#050813] px-6 py-10 text-[#191C18] dark:text-[#EFF2EB] md:py-16">
      <div className="pointer-events-none absolute -left-20 -top-20 h-80 w-80 rounded-full bg-[#FDE68A]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-96 w-96 rounded-full bg-[#73FCCF]/15 blur-3xl" />

      <header className="mb-10 flex items-center justify-between">
        <span className="font-headline text-4xl font-extrabold tracking-tighter md:text-3xl">SureDeal</span>
      </header>

      <main className="flex min-h-[70vh] items-center justify-center">
        <SessionExpiredInterrupt returnHref={next} signInHref={signInHref} />
      </main>
    </div>
  );
}


