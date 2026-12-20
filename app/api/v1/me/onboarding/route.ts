// POST /api/v1/me/onboarding — choose your handle, name and mark
// (docs/app/API.md §3). Same rules as the web form. Once the handle is
// set it never changes; sending the same one again answers 200.

import { completeOnboarding } from "@/lib/onboarding";
import { meView } from "@/lib/api-v1-views";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request, { needsHandle: false });
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const result = await completeOnboarding(auth.user, {
    handle: body.handle,
    name: body.name,
    mark: body.mark,
  });
  if (result.ok) return ok(meView(result.user));
  if (result.reason === "invalid") return invalid(result.field, result.message);
  return apiError(409, "conflict", result.message, { field: result.field });
});
