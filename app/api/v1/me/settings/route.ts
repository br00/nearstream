// GET   /api/v1/me/settings — your name, mark, site privacy and digest.
// PATCH /api/v1/me/settings — change any of them (docs/app/API.md §3b).
// The same store calls as the web's /api/profile and /api/preferences.

import { revalidatePath } from "next/cache";
import { userStore } from "@/lib/user-store";
import { resolveSitePrivacy } from "@/lib/tenant-visibility";
import { normalizeProfileMark } from "@/lib/profile-mark-variants";
import { invalid, notFound, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { isEmailDigestFrequency, isSitePrivacy, type User, type UserPreferences } from "@/schemas/user";

const MAX_NAME = 80;
const MARKS = 10;

function settingsView(user: User) {
  return {
    name: user.displayName || user.handle || "",
    mark: normalizeProfileMark(user.profileMark),
    sitePrivacy: resolveSitePrivacy(user),
    emailDigest: user.preferences?.emailDigest ?? "daily",
  };
}

export const GET = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  return ok(settingsView(auth.user));
});

export const PATCH = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { name, mark, sitePrivacy, emailDigest } = body;

  const trimmed = typeof name === "string" ? name.trim() : undefined;
  if (name !== undefined && (!trimmed || trimmed.length > MAX_NAME)) {
    return invalid("name", `name must be 1–${MAX_NAME} characters.`);
  }
  if (mark !== undefined && (typeof mark !== "number" || !Number.isInteger(mark) || mark < 0 || mark >= MARKS)) {
    return invalid("mark", "mark must be a whole number from 0 to 9.");
  }
  if (sitePrivacy !== undefined && !isSitePrivacy(sitePrivacy)) {
    return invalid("sitePrivacy", "sitePrivacy must be public, friends or private.");
  }
  if (emailDigest !== undefined && !isEmailDigestFrequency(emailDigest)) {
    return invalid("emailDigest", "emailDigest must be daily or off.");
  }

  const id = auth.user.id;
  if (trimmed !== undefined) await userStore.setDisplayName(id, trimmed);
  if (typeof mark === "number") await userStore.setProfileMark(id, mark);
  const patch: Partial<UserPreferences> = {
    ...(sitePrivacy !== undefined ? { sitePrivacy } : {}),
    ...(emailDigest !== undefined ? { emailDigest } : {}),
  };
  if (Object.keys(patch).length > 0) await userStore.setPreferences(id, patch);

  const user = await userStore.getById(id);
  if (!user) return notFound("No such user.");
  if (user.handle) {
    for (const path of ["", "/stream", "/library", "/library/inventory", "/rss.xml"]) revalidatePath(`/${user.handle}${path}`);
  }
  return ok(settingsView(user));
});
