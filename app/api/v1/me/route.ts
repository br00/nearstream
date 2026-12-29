// GET /api/v1/me — who this token belongs to. `handle` is null until
// onboarding is done on the web.
// DELETE /api/v1/me — delete the account and everything in it (§3,
// "Deleting your account"). Works before onboarding too.

import { meView } from "@/lib/api-v1-views";
import { noContent, ok, requireUser, v1 } from "@/lib/api-v1";
import { deleteAccount } from "@/lib/account-delete";

export const GET = v1(async (request: Request) => {
  const auth = await requireUser(request, { needsHandle: false });
  if (auth instanceof Response) return auth;
  return ok(meView(auth.user));
});

export const DELETE = v1(async (request: Request) => {
  const auth = await requireUser(request, { needsHandle: false });
  if (auth instanceof Response) return auth;
  await deleteAccount(auth.user);
  return noContent();
});
