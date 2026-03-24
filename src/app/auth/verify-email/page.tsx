import Link from "next/link";
import { Shield } from "lucide-react";
import { verifyEmailToken } from "@/lib/auth-tokens";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; token?: string }>;
}) {
  const { email, token } = await searchParams;

  let verified = false;
  if (email && token) {
    verified = await verifyEmailToken(email, token);
  }

  return (
    <div className="min-h-screen bg-sd-bg-dark flex items-center justify-center p-6 relative">
      <div className="absolute inset-0 bg-grid opacity-20" />
      <div className="relative w-full max-w-md animate-slide-up text-center">
        <div className="mb-8">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <span className="text-2xl font-bold">SureDeal</span>
          </Link>
        </div>

        <div className="glass-card glow-sm p-8">
          {verified ? (
            <>
              <h1 className="text-2xl font-bold mb-2">Email verified</h1>
              <p className="text-sd-text-muted mb-6">
                Your account is now verified. Continue to sign in.
              </p>
              <Link href="/auth/login?verified=true" className="btn-primary w-full justify-center">
                Go to Sign In
              </Link>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold mb-2">Verification failed</h1>
              <p className="text-sd-text-muted mb-6">
                This link is invalid or has expired. Request a new verification link.
              </p>
              <Link href="/auth/login" className="btn-secondary w-full justify-center">
                Back to Sign In
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
