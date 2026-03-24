"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Shield, Mail, Lock, Eye, EyeOff, ArrowRight, Loader2 } from "lucide-react";

interface LoginClientProps {
  registered: boolean;
  verified: boolean;
  passwordReset: boolean;
}

export function LoginClient({
  registered,
  verified,
  passwordReset,
}: LoginClientProps) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", {
        email: form.email,
        password: form.password,
        redirect: false,
      });

      if (!result || result.error) {
        setError(result?.error || "Invalid email or password");
        setLoading(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-sd-bg-dark flex items-center justify-center p-6 relative">
      <div className="absolute inset-0 bg-grid opacity-20" />
      <div className="absolute top-1/3 left-1/3 w-80 h-80 bg-sd-primary/10 rounded-full blur-3xl" />

      <div className="relative w-full max-w-md animate-slide-up">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <span className="text-2xl font-bold">SureDeal</span>
          </Link>
          <h1 className="text-2xl font-bold mt-6 mb-2">Welcome back</h1>
          <p className="text-sd-text-muted">Sign in to manage your escrow deals</p>
        </div>

        <div className="glass-card glow-sm p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {registered && (
              <div className="p-3 rounded-lg bg-sd-primary/10 border border-sd-primary/20 text-sd-primary-light text-sm">
                Account created. Check your email for verification instructions.
              </div>
            )}
            {verified && (
              <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm">
                Email verified. You can now sign in.
              </div>
            )}
            {passwordReset && (
              <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm">
                Password reset successful. Sign in with your new password.
              </div>
            )}
            {error && (
              <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-2 text-sd-text-muted">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-sd-text-muted" />
                <input
                  type="email"
                  className="input-field !pl-10"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2 text-sd-text-muted">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-sd-text-muted" />
                <input
                  type={showPassword ? "text" : "password"}
                  className="input-field !pl-10 !pr-10"
                  placeholder="********"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sd-text-muted hover:text-sd-text transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="mt-2 text-right">
                <Link href="/auth/forgot-password" className="text-xs text-sd-primary-light hover:underline">
                  Forgot password?
                </Link>
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full justify-center !py-3.5">
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  Sign In <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="text-center mt-6 text-sd-text-muted text-sm">
          Don&apos;t have an account?{" "}
          <Link href="/auth/register" className="text-sd-primary-light hover:underline font-medium">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
