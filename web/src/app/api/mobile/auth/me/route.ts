import { NextRequest, NextResponse } from "next/server";
import { authenticateMobileAccessToken, readBearerToken } from "@/lib/mobile-auth";

export async function GET(req: NextRequest) {
  const accessToken = readBearerToken(req.headers.get("authorization"));
  if (!accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session = await authenticateMobileAccessToken(accessToken);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    user: session.user,
    sessionId: session.sessionId,
  });
}

