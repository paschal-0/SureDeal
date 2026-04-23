import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { authenticateMobileAccessToken, readBearerToken } from "@/lib/mobile-auth";
import type { UserRole } from "@prisma/client";

export interface RequestUser {
  id: string;
  email?: string | null;
  role?: UserRole;
  authSource: "web" | "mobile";
}

export async function getRequestUser(req: NextRequest): Promise<RequestUser | null> {
  const webSession = await auth();
  if (webSession?.user?.id) {
    return {
      id: webSession.user.id,
      email: webSession.user.email,
      role: webSession.user.role,
      authSource: "web",
    };
  }

  const accessToken = readBearerToken(req.headers.get("authorization"));
  if (!accessToken) return null;

  const mobileSession = await authenticateMobileAccessToken(accessToken);
  if (!mobileSession?.user?.id) return null;

  return {
    id: mobileSession.user.id,
    email: mobileSession.user.email,
    role: mobileSession.user.role,
    authSource: "mobile",
  };
}

