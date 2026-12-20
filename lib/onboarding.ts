// Choosing a handle, name and mark: the one step between signing in for
// the first time and having a site. Shared by the web form
// (app/api/onboarding) and the app (app/api/v1/me/onboarding), so both
// follow the same rules and both befriend the inviter.

import { userStore } from "@/lib/user-store";
import { befriendInviter } from "@/lib/invites";
import { normalizeProfileMark } from "@/lib/profile-mark-variants";
import { isValidHandle, type User } from "@/schemas/user";

export const DISPLAY_NAME_MAX = 80;

export type OnboardingInput = { handle: unknown; name: unknown; mark: unknown };

export type OnboardingResult =
  | { ok: true; user: User }
  | { ok: false; field: "handle" | "name"; reason: "invalid" | "taken" | "already_set"; message: string };

export function normalizeHandle(raw: string): string {
  return raw.trim().toLowerCase();
}

export const HANDLE_RULES =
  "Handle must be 2–32 chars, lowercase letters / digits / hyphens, and not a reserved word.";

/** Sets the handle once. Sending the same handle again is a no-op that
 *  answers with the user; a different one after it's set is refused. */
export async function completeOnboarding(user: User, input: OnboardingInput): Promise<OnboardingResult> {
  if (typeof input.handle !== "string") {
    return { ok: false, field: "handle", reason: "invalid", message: HANDLE_RULES };
  }
  const handle = normalizeHandle(input.handle);
  if (!isValidHandle(handle)) {
    return { ok: false, field: "handle", reason: "invalid", message: HANDLE_RULES };
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) {
    return { ok: false, field: "name", reason: "invalid", message: "A name is required." };
  }
  if (name.length > DISPLAY_NAME_MAX) {
    return {
      ok: false,
      field: "name",
      reason: "invalid",
      message: `Name must be ${DISPLAY_NAME_MAX} characters or fewer.`,
    };
  }

  if (user.handle) {
    if (user.handle !== handle) {
      return { ok: false, field: "handle", reason: "already_set", message: "Your handle is already set." };
    }
    await befriendInviter(user);
    return { ok: true, user };
  }

  const taken = await userStore.getByHandle(handle);
  if (taken && taken.id !== user.id) {
    return { ok: false, field: "handle", reason: "taken", message: `The handle "${handle}" is taken.` };
  }

  const mark = normalizeProfileMark(typeof input.mark === "string" ? Number(input.mark) : input.mark);
  const updated = (await userStore.setHandleAndName(user.id, handle, name, mark)) ?? user;
  await befriendInviter(updated);
  return { ok: true, user: updated };
}

/** Whether a handle could be chosen right now. */
export async function handleAvailability(
  raw: string,
): Promise<{ handle: string; valid: boolean; available: boolean }> {
  const handle = normalizeHandle(raw);
  if (!isValidHandle(handle)) return { handle, valid: false, available: false };
  return { handle, valid: true, available: !(await userStore.getByHandle(handle)) };
}
