import { cn } from "@/lib/utils";

interface SkeletonBlockProps {
  className?: string;
}

function SkeletonBlock({ className }: SkeletonBlockProps) {
  return <div className={cn("sd-skeleton rounded-lg", className)} aria-hidden />;
}

export function TableHeavyPageSkeleton({ withSidebar = true }: { withSidebar?: boolean }) {
  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <header className="sticky top-0 z-40 flex items-center justify-between bg-[#F2F4ED] dark:bg-[#0B1227]/80 px-6 py-3 backdrop-blur-2xl">
        <div className="flex items-center gap-6">
          <span className="font-headline text-2xl font-bold">SureDeal</span>
          <div className="hidden items-center gap-6 md:flex">
            <span className="text-sm font-bold text-[#006C52]">Dashboard</span>
            <span className="text-sm text-[#191C18] dark:text-[#EFF2EB]/60">Transactions</span>
            <span className="text-sm text-[#191C18] dark:text-[#EFF2EB]/60">Analytics</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-8 w-8 rounded-full" />
          <SkeletonBlock className="h-8 w-8 rounded-full" />
          <SkeletonBlock className="h-8 w-8 rounded-full" />
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-60px)]">
        {withSidebar ? (
          <aside className="hidden w-64 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] p-6 lg:flex">
            <div className="mb-8">
              <div className="mb-3 flex items-center gap-3">
                <SkeletonBlock className="h-8 w-8 rounded-lg" />
                <SkeletonBlock className="h-6 w-32" />
              </div>
              <SkeletonBlock className="h-3 w-28" />
            </div>

            <div className="space-y-3">
              <SkeletonBlock className="h-10 w-full rounded-full" />
              <SkeletonBlock className="h-10 w-full rounded-full" />
              <SkeletonBlock className="h-10 w-full rounded-full" />
              <SkeletonBlock className="h-10 w-full rounded-full" />
              <SkeletonBlock className="h-10 w-full rounded-full" />
            </div>

            <SkeletonBlock className="mt-8 h-11 w-full rounded-full" />
            <div className="mt-auto pt-6">
              <SkeletonBlock className="h-10 w-40" />
            </div>
          </aside>
        ) : null}

        <main className={cn("flex-1 p-6 md:p-12", withSidebar ? "lg:ml-64" : "")}>
          <div className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="space-y-4">
              <SkeletonBlock className="h-10 w-64" />
              <SkeletonBlock className="h-4 w-96 opacity-70" />
            </div>
            <div className="flex gap-3">
              <SkeletonBlock className="h-12 w-32 rounded-full" />
              <SkeletonBlock className="h-12 w-12 rounded-full" />
            </div>
          </div>

          <div className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <div key={key} className="rounded-3xl bg-white dark:bg-[#111A42] p-8 shadow-sm">
                <SkeletonBlock className="mb-6 h-4 w-24" />
                <SkeletonBlock className="mb-2 h-10 w-40" />
                <SkeletonBlock className="h-4 w-16 opacity-60" />
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] shadow-sm">
            <div className="grid grid-cols-12 gap-4 border-b border-[#E7E9E2] px-8 py-6">
              <SkeletonBlock className="col-span-4 h-4 w-24" />
              <SkeletonBlock className="col-span-2 h-4 w-16" />
              <SkeletonBlock className="col-span-2 h-4 w-20" />
              <SkeletonBlock className="col-span-2 h-4 w-16" />
              <SkeletonBlock className="col-span-2 h-4 w-12 justify-self-end" />
            </div>

            <div className="divide-y divide-[#E7E9E2]">
              {Array.from({ length: 5 }).map((_, rowIndex) => (
                <div key={rowIndex} className="grid grid-cols-12 items-center gap-4 px-8 py-8">
                  <div className="col-span-4 flex items-center gap-4">
                    <SkeletonBlock className="h-10 w-10 rounded-full" />
                    <div className="space-y-2">
                      <SkeletonBlock className="h-4 w-36" />
                      <SkeletonBlock className="h-3 w-24 opacity-60" />
                    </div>
                  </div>
                  <SkeletonBlock className="col-span-2 h-4 w-24" />
                  <SkeletonBlock className="col-span-2 h-6 w-20 rounded-full opacity-70" />
                  <SkeletonBlock className="col-span-2 h-4 w-16" />
                  <SkeletonBlock className="col-span-2 h-8 w-8 justify-self-end rounded-full" />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 flex items-center justify-between px-1">
            <SkeletonBlock className="h-4 w-40 opacity-60" />
            <div className="flex gap-2">
              <SkeletonBlock className="h-10 w-10 rounded-lg" />
              <SkeletonBlock className="h-10 w-10 rounded-lg" />
              <SkeletonBlock className="h-10 w-10 rounded-lg" />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export function DetailWorkbenchSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] p-6 md:p-10">
      <div className="mb-8 flex items-center justify-between">
        <SkeletonBlock className="h-10 w-72" />
        <SkeletonBlock className="h-10 w-40 rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-3">
          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <SkeletonBlock className="mb-4 h-4 w-24" />
            <SkeletonBlock className="mb-3 h-8 w-40" />
            <SkeletonBlock className="h-3 w-36" />
          </div>
          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <SkeletonBlock className="mb-3 h-4 w-28" />
            <SkeletonBlock className="h-24 w-full rounded-2xl" />
          </div>
        </div>

        <div className="space-y-4 xl:col-span-6">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
              <SkeletonBlock className="mb-3 h-4 w-32" />
              <SkeletonBlock className="mb-2 h-6 w-80" />
              <SkeletonBlock className="h-4 w-full" />
            </div>
          ))}
        </div>

        <div className="space-y-4 xl:col-span-3">
          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <SkeletonBlock className="mb-4 h-4 w-28" />
            <SkeletonBlock className="mb-3 h-11 w-full rounded-full" />
            <SkeletonBlock className="mb-3 h-11 w-full rounded-full" />
            <SkeletonBlock className="h-11 w-full rounded-full" />
          </div>
          <div className="rounded-3xl bg-white dark:bg-[#111A42] p-6">
            <SkeletonBlock className="mb-3 h-4 w-24" />
            <SkeletonBlock className="h-20 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function FormPageSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] p-6 md:p-10">
      <div className="mx-auto max-w-4xl">
        <SkeletonBlock className="mb-4 h-10 w-64" />
        <SkeletonBlock className="mb-10 h-4 w-96 opacity-70" />

        <div className="space-y-6 rounded-3xl bg-white dark:bg-[#111A42] p-8">
          <div>
            <SkeletonBlock className="mb-3 h-4 w-36" />
            <SkeletonBlock className="h-12 w-full rounded-2xl" />
          </div>
          <div>
            <SkeletonBlock className="mb-3 h-4 w-44" />
            <SkeletonBlock className="h-32 w-full rounded-2xl" />
          </div>
          <div>
            <SkeletonBlock className="mb-3 h-4 w-40" />
            <SkeletonBlock className="h-28 w-full rounded-2xl" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <SkeletonBlock className="h-11 w-32 rounded-full" />
            <SkeletonBlock className="h-11 w-40 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

