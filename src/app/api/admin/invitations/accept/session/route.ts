import { AdminInvitationStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  hashAdminInvitationToken,
} from "@/lib/admin-invitations";
import {
  ADMIN_INVITE_SESSION_COOKIE,
  ADMIN_INVITE_SESSION_TTL_SECONDS,
  getAdminInviteCookieOptions,
} from "@/lib/admin-invite-session";
import { db } from "@/lib/db";

type TokenPayload = {
  token?: unknown;
};

export async function POST(req: NextRequest) {
  let body: TokenPayload = {};
  try {
    body = (await req.json()) as TokenPayload;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (token.length < 16 || token.length > 256) {
    return NextResponse.json({ error: "Invalid invitation token." }, { status: 400 });
  }

  const invitation = await db.adminInvitation.findUnique({
    where: { tokenHash: hashAdminInvitationToken(token) },
    select: {
      id: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!invitation) {
    return NextResponse.json({ error: "Invalid invitation token." }, { status: 404 });
  }

  if (invitation.status === AdminInvitationStatus.REVOKED) {
    return NextResponse.json({ error: "Invitation has been revoked." }, { status: 400 });
  }
  if (invitation.status === AdminInvitationStatus.ACCEPTED) {
    return NextResponse.json({ error: "Invitation has already been accepted." }, { status: 400 });
  }
  if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Invitation has expired." }, { status: 400 });
  }

  const response = NextResponse.json({
    ok: true,
    message: "Invitation is ready for secure sign-in continuation.",
  });

  response.cookies.set(ADMIN_INVITE_SESSION_COOKIE, token, {
    ...getAdminInviteCookieOptions(),
    maxAge: ADMIN_INVITE_SESSION_TTL_SECONDS,
  });

  return response;
}
