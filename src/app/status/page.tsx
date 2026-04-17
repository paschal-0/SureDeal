export default function StatusPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-20">
      <h1 className="text-4xl font-black tracking-tight">System Status</h1>
      <p className="mt-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
        Current service state: Nominal. For incident updates, contact support.
      </p>
    </main>
  );
}
