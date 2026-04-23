export const ADMIN_INVITE_SESSION_COOKIE = "sd_admin_invite_token";
export const ADMIN_INVITE_SESSION_TTL_SECONDS = 15 * 60;

export function getAdminInviteCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}
