// GET /api/v1/handles/{handle} — can this handle be chosen? (docs/app/API.md §3)
// Signed in, before or after onboarding, so only someone choosing a handle
// asks. Handles are public anyway: they are in every site's URL.

import { handleAvailability, HANDLE_RULES } from "@/lib/onboarding";
import { invalid, ok, requireUser, v1 } from "@/lib/api-v1";

type Context = { params: Promise<{ handle: string }> };

export const GET = v1(async (request: Request, { params }: Context) => {
  const auth = await requireUser(request, { needsHandle: false });
  if (auth instanceof Response) return auth;
  const { handle: raw } = await params;
  const result = await handleAvailability(decodeURIComponent(raw));
  if (!result.valid) return invalid("handle", HANDLE_RULES);
  return ok({ handle: result.handle, available: result.available });
});
