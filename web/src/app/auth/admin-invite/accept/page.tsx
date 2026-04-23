import { AdminInvitationStatus } from "@prisma/client";
import {
  hashAdminInvitationToken,
  invitationRoleLabel,
  normalizeInvitationEmail,
  resolveInvitationState,
} from "@/lib/admin-invitations";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminInviteAcceptClient, type AdminInviteState, type InvitePayload } from "./accept-client";

function fallbackInvite(token: string): InvitePayload {
  return {
    token,
    inviterName: "SureDeal Security",
    inviterAvatar: "",
    inviteeEmail: "unknown@suredeal.local",
    roleLabel: "Admin",
    inviteReference: "INV-INVALID",
  };
}

export default async function AdminInviteAcceptPage({
  searchParams,
}: {
  searchParams: Promise<{
    token?: string;
  }>;
}) {
  const params = await searchParams;
  const session = await auth();
  const token = (params.token || "").trim();
  const now = new Date();

  if (!token || token.length < 16) {
    return (
      <AdminInviteAcceptClient
        state={"invalid" as AdminInviteState}
        invite={fallbackInvite(token)}
        canDirectExistingAccept={false}
      />
    );
  }

  const tokenHash = hashAdminInvitationToken(token);
  const invitation = await db.adminInvitation.findUnique({
    where: { tokenHash },
    include: {
      invitedBy: {
        select: {
          name: true,
          email: true,
          image: true,
        },
      },
    },
  });

  if (!invitation) {
    return (
      <AdminInviteAcceptClient
        state={"invalid" as AdminInviteState}
        invite={fallbackInvite(token)}
        canDirectExistingAccept={false}
      />
    );
  }

  if (
    invitation.status === AdminInvitationStatus.PENDING &&
    invitation.expiresAt &&
    invitation.expiresAt <= now
  ) {
    await db.adminInvitation.update({
      where: { id: invitation.id },
      data: { status: AdminInvitationStatus.EXPIRED },
    });
    invitation.status = AdminInvitationStatus.EXPIRED;
  }

  const existingUser = await db.user.findUnique({
    where: { email: normalizeInvitationEmail(invitation.inviteeEmail) },
    select: { id: true, email: true },
  });

  const state = resolveInvitationState({
    invitation: {
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    },
    existingUserId: existingUser?.id,
  });

  const sessionEmail = session?.user?.email
    ? normalizeInvitationEmail(session.user.email)
    : null;
  const canDirectExistingAccept =
    state === "valid_existing" &&
    sessionEmail === normalizeInvitationEmail(invitation.inviteeEmail);

  const invite: InvitePayload = {
    token,
    inviterName: invitation.invitedBy.name || invitation.invitedBy.email,
    inviterAvatar: invitation.invitedBy.image || "",
    inviteeEmail: invitation.inviteeEmail,
    roleLabel: invitationRoleLabel(invitation.targetRole),
    inviteReference: invitation.id.slice(-10).toUpperCase(),
  };

  return (
    <AdminInviteAcceptClient
      state={state}
      invite={invite}
      canDirectExistingAccept={canDirectExistingAccept}
    />
  );
}
