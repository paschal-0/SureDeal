import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { KycClient } from "./kyc-client";

export default async function KycPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/session-expired");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10">
      <KycClient />
    </main>
  );
}
