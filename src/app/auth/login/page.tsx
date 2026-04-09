import { LoginClient } from "./login-client";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    registered?: string;
    verified?: string;
    reset?: string;
    inviteToken?: string;
    accept?: string;
  }>;
}) {
  const params = await searchParams;

  return (
    <LoginClient
      registered={params.registered === "true"}
      verified={params.verified === "true"}
      passwordReset={params.reset === "true"}
      inviteToken={params.inviteToken}
      acceptInvite={params.accept === "true"}
    />
  );
}
