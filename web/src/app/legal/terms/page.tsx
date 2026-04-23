export default function TermsOfServicePage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-20">
      <h1 className="text-4xl font-black tracking-tight">Terms of Service</h1>
      <p className="mt-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
        By using SureDeal, you agree to provide accurate identity information, avoid prohibited
        activity, and follow escrow and dispute procedures.
      </p>
      <ul className="mt-6 list-disc space-y-2 pl-6 text-sm text-[#444935] dark:text-[#9EA8CC]">
        <li>Escrow release follows agreed milestones and platform rules.</li>
        <li>Disputes require truthful evidence and timely responses.</li>
        <li>Violation may lead to account restriction or termination.</li>
      </ul>
    </main>
  );
}
