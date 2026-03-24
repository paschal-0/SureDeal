import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  let database = "up";

  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "down";
  }

  const checks = {
    database,
    nextAuthSecretConfigured: Boolean(process.env.NEXTAUTH_SECRET),
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
  };

  const healthy =
    checks.database === "up" &&
    checks.nextAuthSecretConfigured &&
    checks.paystackConfigured;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      checks,
    },
    { status: healthy ? 200 : 503 }
  );
}
