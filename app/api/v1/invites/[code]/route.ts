// GET /api/v1/invites/{code} — who invited you, before you give an email
// (docs/app/API.md §2a). No sign-in: the person asking has no account yet.
// Unknown, used and expired codes are the same 404.

import { findOpenInvite } from "@/lib/invites";
import { addressOf } from "@/lib/protocol";
import { apiError, clientIp, notFound, ok, RateLimit, v1 } from "@/lib/api-v1";

const perIp = new RateLimit(30, 15 * 60 * 1000);

type Context = { params: Promise<{ code: string }> };

export const GET = v1(async (request: Request, { params }: Context) => {
  const wait = perIp.hit(clientIp(request));
  if (wait > 0) {
    return apiError(429, "slow_down", "Too many attempts.", { retryAfterSeconds: wait });
  }
  const { code } = await params;
  const open = await findOpenInvite(decodeURIComponent(code));
  if (!open) return notFound("That invite isn't valid any more.");
  return ok({
    invitedBy: {
      name: open.inviter.displayName || open.inviter.handle,
      address: addressOf(open.inviter),
    },
    expiresAt: open.row.expiresAt,
  });
});
