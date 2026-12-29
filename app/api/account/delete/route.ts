// POST /api/account/delete — the web's "Delete account" at the bottom of
// /settings (docs/app/API.md §3, "Deleting your account"). The form asks
// for the handle typed out, so a stray click can't do it. On success the
// session goes and the person lands on the home page.

import { destroySession, getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { deleteAccount } from "@/lib/account-delete";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.redirect(new URL("/login", request.url), 303);
  const user = await userStore.getById(session.userId);
  if (!user) {
    await destroySession();
    return Response.redirect(new URL("/", request.url), 303);
  }

  const form = await request.formData();
  const confirm = form.get("confirm");
  if (typeof confirm !== "string" || confirm.trim().toLowerCase() !== user.handle) {
    return errorRedirect(request, `Type ${user.handle} to confirm.`);
  }

  try {
    await deleteAccount(user);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[POST /api/account/delete] failed", err);
    return errorRedirect(request, `Could not delete everything — ${message}. Try again.`);
  }
  await destroySession();
  return Response.redirect(new URL("/", request.url), 303);
}

function errorRedirect(request: Request, message: string): Response {
  const url = new URL("/settings", request.url);
  url.searchParams.set("delete-error", message);
  url.hash = "delete";
  return Response.redirect(url, 303);
}
