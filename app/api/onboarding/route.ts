import { getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { completeOnboarding } from "@/lib/onboarding";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const current = await userStore.getById(session.userId);
  if (!current) return errorRedirect(request, "user not found");
  if (current.handle) {
    return Response.redirect(new URL("/studio", request.url), 303);
  }

  const form = await request.formData();
  const result = await completeOnboarding(current, {
    handle: form.get("handle"),
    name: form.get("displayName"),
    mark: form.get("profileMark") ?? undefined,
  });
  if (!result.ok) return errorRedirect(request, result.message);

  // Slice 37: first-time onboarding lands on /welcome instead of /studio.
  // Gives the new friend a proper "you're in" moment with their URL,
  // share button, and two clear next steps (add a friend, write first
  // post) before dropping them into a compose form.
  return Response.redirect(new URL("/welcome", request.url), 303);
}

function errorRedirect(request: Request, message: string): Response {
  const url = new URL("/onboarding", request.url);
  url.searchParams.set("error", message);
  return Response.redirect(url, 303);
}
