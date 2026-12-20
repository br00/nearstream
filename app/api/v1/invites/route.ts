// POST /api/v1/invites — make an invite; GET — your invites, newest first
// (docs/app/API.md §2a). Any member can invite; the limit only blunts a
// stolen phone.

import { createInvite, listInvites } from "@/lib/invites";
import { inviteView } from "@/lib/api-v1-views";
import { userStore } from "@/lib/user-store";
import { apiError, ok, RateLimit, requireUser, v1 } from "@/lib/api-v1";

const perUser = new RateLimit(20, 24 * 60 * 60 * 1000);

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const wait = perUser.hit(auth.user.id);
  if (wait > 0) {
    return apiError(429, "slow_down", "Too many invites today.", { retryAfterSeconds: wait });
  }
  const row = await createInvite(auth.user);
  return ok(inviteView(row, null), 201);
});

export const GET = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const rows = await listInvites(auth.user.id);
  const invites = await Promise.all(
    rows.map(async (row) =>
      inviteView(row, row.usedBy ? await userStore.getByEmail(row.usedBy) : null),
    ),
  );
  return ok({ invites });
});
