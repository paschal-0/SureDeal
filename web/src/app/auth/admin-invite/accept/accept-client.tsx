"use client";

import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Eye, EyeOff, Info, Loader2, ShieldCheck, TimerOff } from "lucide-react";

export type AdminInviteState =
  | "valid_new"
  | "valid_existing"
  | "expired"
  | "revoked"
  | "used"
  | "invalid";

export interface InvitePayload {
  token: string;
  inviterName: string;
  inviterAvatar: string;
  inviteeEmail: string;
  roleLabel: string;
  inviteReference: string;
}

function errorCopy(state: AdminInviteState) {
  if (state === "expired") {
    return {
      title: "Invite link expired",
      description: "This token expired after the configured window. Request a new invitation from the inviter.",
    };
  }
  if (state === "revoked") {
    return {
      title: "Invite has been revoked",
      description: "This invitation was revoked by an administrator and can no longer be accepted.",
    };
  }
  if (state === "used") {
    return {
      title: "Invite already used",
      description: "This invitation has already been accepted. Sign in with your existing account.",
    };
  }
  return {
    title: "Invalid invitation",
    description: "We could not validate this invite token. Verify the link and try again.",
  };
}

export function AdminInviteAcceptClient({
  state,
  invite,
  canDirectExistingAccept,
}: {
  state: AdminInviteState;
  invite: InvitePayload;
  canDirectExistingAccept: boolean;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [routingToLogin, setRoutingToLogin] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);
  const [successNote, setSuccessNote] = useState("");

  const isValidFlow = state === "valid_new" || state === "valid_existing";
  const invalidStateCopy = useMemo(() => errorCopy(state), [state]);

  async function submitAcceptance(payload: Record<string, unknown>) {
    const response = await fetch("/api/admin/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body?.error || "Unable to accept invitation.");
    }
    return body;
  }

  async function stashInviteTokenForLogin() {
    const response = await fetch("/api/admin/invitations/accept/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: invite.token }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        (body as { error?: string }).error ||
          "Unable to prepare secure sign-in continuation."
      );
    }
  }

  async function handleLoginAndAccept() {
    setError("");
    setRoutingToLogin(true);
    try {
      await stashInviteTokenForLogin();
      router.push("/auth/login?accept=true");
    } catch (routeError) {
      setError(
        routeError instanceof Error
          ? routeError.message
          : "Unable to continue to secure sign in."
      );
    } finally {
      setRoutingToLogin(false);
    }
  }

  async function handleCompleteInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (state !== "valid_new") return;
    if (fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!acceptedPolicy) {
      setError("You must acknowledge the security policy.");
      return;
    }

    setSubmitting(true);
    try {
      await submitAcceptance({
        token: invite.token,
        fullName: fullName.trim(),
        password,
      });
      setCompleted(true);
      setSuccessNote("Invitation accepted. Continue to verify your email before admin access is activated.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to accept invitation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcceptExistingAccount() {
    setError("");
    setSubmitting(true);
    try {
      await submitAcceptance({ token: invite.token });
      setCompleted(true);
      setSuccessNote("Invitation accepted. Your role grant is now active for this account.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to accept invitation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] text-[#191C18] dark:text-[#EFF2EB]">
      <div className="pointer-events-none fixed inset-0 opacity-15 [background:radial-gradient(circle_at_top_left,_#C8F542_0,_transparent_50%),radial-gradient(circle_at_top_right,_#73FCCF_0,_transparent_50%),radial-gradient(circle_at_bottom_right,_#85FB9A_0,_transparent_50%)]" />

      <main className="relative z-10 flex flex-1 items-center justify-center px-6 py-12">
        <div className="grid w-full max-w-[1200px] grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <section className="space-y-8 lg:col-span-5">
            <div className="space-y-4">
              <span className="inline-block rounded-full bg-[#85FB9A]/30 px-4 py-1 font-label text-sm font-bold tracking-[0.16em] text-[#005320]">
                SECURE INVITE
              </span>
              <h1 className="font-headline text-6xl font-extrabold leading-[1.1] tracking-tight text-[#191C18] dark:text-[#EFF2EB]">
                Elevate your <span className="text-[#4F6600]">oversight.</span>
              </h1>
              <p className="max-w-md text-lg text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                Join the SureDeal administrative ecosystem with a high-confidence access flow designed for precision.
              </p>
            </div>

            <div className="relative overflow-hidden rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 dark:border-[#2A3550] bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-8">
              <div className="absolute inset-0 bg-gradient-to-br from-[#3ECFA5]/10 to-transparent" />
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-label text-sm font-medium uppercase tracking-tight text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Security Protocol</span>
                  <ShieldCheck className="h-5 w-5 text-[#4F6600]" />
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
                  <div className="h-full w-[92%] bg-[#4F6600]" />
                </div>
                <div className="flex items-end justify-between">
                  <div>
                    <div className="font-mono text-4xl font-bold">99.9%</div>
                    <div className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Uptime SLA Confirmed</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Identity Trust Score</div>
                    <div className="font-mono text-sm font-bold text-[#006E2D]">OPTIMAL</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="lg:col-span-7">
            {!isValidFlow ? (
              <div className="rounded-3xl border border-[#BA1A1A]/25 bg-white dark:bg-[#111A42] dark:bg-[#121a2f]/75 p-8 shadow-[0_40px_60px_rgba(25,28,24,0.04)] backdrop-blur-xl">
                <div className="mb-6 flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FFDAD6] text-[#BA1A1A]">
                    {state === "expired" ? <TimerOff className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
                  </div>
                  <div>
                    <h3 className="font-headline text-3xl font-bold text-[#93000A]">{invalidStateCopy.title}</h3>
                    <p className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{invalidStateCopy.description}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/auth/login"
                    className="rounded-full bg-[#191C18] px-6 py-3 text-sm font-bold text-white"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/dashboard"
                    className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
                  >
                    Back to Dashboard
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-white/40 bg-white dark:bg-[#111A42] dark:bg-[#121a2f]/75 p-10 shadow-[0_40px_60px_rgba(25,28,24,0.04)] backdrop-blur-xl md:col-span-2">
                    <div className="mb-8 flex items-center gap-4">
                      <div className="h-14 w-14 overflow-hidden rounded-full bg-[#E7E9E2] dark:bg-[#171F3D]">
                        {invite.inviterAvatar ? (
                          <Image
                            src={invite.inviterAvatar}
                            alt="Inviter portrait"
                            className="h-full w-full object-cover"
                            width={56}
                            height={56}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center font-headline text-sm font-bold text-[#4F6600]">
                            {invite.inviterName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                    <div>
                      <h3 className="font-headline text-3xl font-bold">{invite.inviterName} invited you</h3>
                      <p className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                        Role: <span className="font-mono font-medium text-[#4F6600]">{invite.roleLabel}</span>
                      </p>
                    </div>
                  </div>

                  {state === "valid_new" ? (
                    <form className="space-y-6" onSubmit={handleCompleteInvitation}>
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <label className="ml-2 text-xs font-bold uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                            Full Name
                          </label>
                          <input
                            className="w-full rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-4 ring-1 ring-[#C4C9AF]/35 focus:ring-2 focus:ring-[#C8F542]"
                            placeholder="Sarah Chen"
                            value={fullName}
                            onChange={(event) => setFullName(event.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="ml-2 text-xs font-bold uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                            Work Email
                          </label>
                          <input
                            className="w-full cursor-not-allowed rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-4 font-mono text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]/70 ring-1 ring-[#C4C9AF]/20"
                            value={invite.inviteeEmail}
                            disabled
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="ml-2 text-xs font-bold uppercase tracking-[0.1em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Set Password</label>
                        <div className="relative">
                          <input
                            className="w-full rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-4 pr-12 ring-1 ring-[#C4C9AF]/35 focus:ring-2 focus:ring-[#C8F542]"
                            placeholder="••••••••••••"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                            minLength={8}
                          />
                          <button
                            type="button"
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                          </button>
                        </div>
                      </div>

                      <label className="flex items-start gap-3 pt-1">
                        <input
                          type="checkbox"
                          className="mt-1 rounded-sm text-[#4F6600] focus:ring-[#4F6600]"
                          checked={acceptedPolicy}
                          onChange={(event) => setAcceptedPolicy(event.target.checked)}
                        />
                        <span className="text-xs leading-relaxed text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                          I acknowledge this role grants access to sensitive audit trails under the SureDeal security policy.
                        </span>
                      </label>

                      {error ? (
                        <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6]/70 px-4 py-2 text-sm text-[#93000A]">
                          {error}
                        </div>
                      ) : null}

                      {completed ? (
                        <div className="rounded-xl border border-[#73FCCF]/40 bg-[#73FCCF]/20 px-4 py-3 text-sm text-[#00513D]">
                          {successNote}
                        </div>
                      ) : null}

                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-5 font-headline text-2xl font-bold text-[#566E00] transition-transform hover:scale-[1.01] disabled:opacity-70"
                      >
                        {submitting ? "Completing..." : "Complete Invitation"}
                        <ArrowRight className="h-5 w-5" />
                      </button>

                      {completed ? (
                        <Link
                          href={`/auth/verify-email?email=${encodeURIComponent(invite.inviteeEmail)}&registered=true`}
                          className="inline-flex w-full items-center justify-center rounded-full bg-[#191C18] px-6 py-3 text-sm font-bold text-white"
                        >
                          Continue to Email Verification
                        </Link>
                      ) : null}
                    </form>
                  ) : (
                    <div className="space-y-6">
                      <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-5 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                        This invite targets an email that already has a SureDeal account. Sign in to link this role grant.
                      </div>
                      {completed ? (
                        <div className="rounded-xl border border-[#73FCCF]/40 bg-[#73FCCF]/20 px-4 py-3 text-sm text-[#00513D]">
                          {successNote}
                        </div>
                      ) : null}
                      {error ? (
                        <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6]/70 px-4 py-2 text-sm text-[#93000A]">
                          {error}
                        </div>
                      ) : null}
                      {canDirectExistingAccept ? (
                        <button
                          type="button"
                          onClick={handleAcceptExistingAccount}
                          disabled={submitting || completed}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-5 font-headline text-2xl font-bold text-[#566E00] transition-transform hover:scale-[1.01] disabled:opacity-60"
                        >
                          {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                          Accept with Current Session
                          <ArrowRight className="h-5 w-5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleLoginAndAccept}
                          disabled={routingToLogin}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-5 font-headline text-2xl font-bold text-[#566E00] transition-transform hover:scale-[1.01] disabled:opacity-60"
                        >
                          {routingToLogin ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : null}
                          Log In and Accept
                          <ArrowRight className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-8">
                  <h4 className="font-headline text-3xl font-bold">Existing Account?</h4>
                  <p className="mt-2 text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                    Sign in with your corporate credentials to link this invite to your current identity.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoginAndAccept}
                    disabled={routingToLogin}
                    className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#4F6600] transition-transform hover:translate-x-1 disabled:opacity-60"
                  >
                    {routingToLogin ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Log in and accept
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="rounded-3xl border border-[#006C52]/10 bg-[#73FCCF]/12 p-8">
                  <div className="flex gap-3">
                    <Info className="mt-0.5 h-5 w-5 text-[#006C52]" />
                    <div>
                      <h4 className="font-headline text-xl font-bold">Security Step</h4>
                      <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                        A 2FA challenge is required after invitation acceptance before privileged admin access is granted.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="relative z-10 p-8 text-center">
        <div className="flex flex-wrap items-center justify-center gap-8 text-xs font-label font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]/45">
          <Link href="/" className="hover:text-[#4F6600]">Privacy Vault</Link>
          <Link href="/" className="hover:text-[#4F6600]">Compliance Audit</Link>
          <Link href="/" className="hover:text-[#4F6600]">SureDeal Console</Link>
        </div>
        <p className="mt-4 font-mono text-[10px] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]/30">
          AES-256 ENCRYPTED SESSION - ID: {invite.inviteReference}
        </p>
      </footer>

      {!isValidFlow ? (
        <div className="pointer-events-none fixed bottom-8 left-1/2 z-20 w-full max-w-lg -translate-x-1/2 px-4">
          <div className="flex items-center gap-4 rounded-2xl border border-[#BA1A1A]/30 bg-white dark:bg-[#111A42] dark:bg-[#121a2f]/80 p-4 backdrop-blur-xl">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FFDAD6] text-[#BA1A1A]">
              <TimerOff className="h-5 w-5" />
            </div>
            <div className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{invalidStateCopy.title}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}


