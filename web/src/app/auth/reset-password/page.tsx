import { ResetPasswordClient } from "./reset-password-client";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; token?: string }>;
}) {
  const params = await searchParams;

  return (
    <ResetPasswordClient
      initialEmail={params.email || ""}
      initialToken={params.token || ""}
    />
  );
}
