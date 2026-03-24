"use client";

import { useState } from "react";
import Link from "next/link";
import { Shield, Mail, ArrowRight, Loader2 } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to process your request.");
        setLoading(false);
        return;
      }

      setSuccess(data.message || "Reset instructions have been sent if the account exists.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-sd-bg-dark flex items-center justify-center p-6 relative">
      <div className="absolute inset-0 bg-grid opacity-20" />
      <div className="relative w-full max-w-md animate-slide-up">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <span className="text-2xl font-bold">SureDeal</span>
          </Link>
          <h1 className="text-2xl font-bold mt-6 mb-2">Reset your password</h1>
          <p className="text-sd-text-muted">We will send reset instructions to your email.</p>
        </div>

        <div className="glass-card glow-sm p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
                {error}
              </div>
            )}
            {success && (
              <div className="p-3 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-sm">
                {success}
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
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full justify-center !py-3.5"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  Send Reset Link <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="text-center mt-6 text-sd-text-muted text-sm">
          Remembered your password?{" "}
          <Link href="/auth/login" className="text-sd-primary-light hover:underline font-medium">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
