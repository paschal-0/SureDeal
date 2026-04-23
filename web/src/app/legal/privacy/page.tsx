export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-20">
      <h1 className="text-4xl font-black tracking-tight">Privacy Policy</h1>
      <p className="mt-4 text-sm text-[#444935] dark:text-[#9EA8CC]">
        SureDeal processes identity, transaction, and dispute evidence data to operate escrow
        services, meet compliance obligations, and prevent fraud.
      </p>
      <ul className="mt-6 list-disc space-y-2 pl-6 text-sm text-[#444935] dark:text-[#9EA8CC]">
        <li>Data used for KYC, fraud controls, and dispute handling.</li>
        <li>Encrypted sensitive fields and restricted staff access.</li>
        <li>Retention and deletion requests handled through support.</li>
      </ul>
    </main>
  );
}
