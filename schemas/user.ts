// A User is a tenant on the instance — one person who signs in and posts.
// "Friend graph is local" (NEARSTREAM.md §05) applies to the *reader's* list
// of who you follow; this is the *instance's* list of who lives here.
//
// `handle` is the URL slug — the user's site lives at `/{handle}` on the
// instance (and at their custom domain, if one is attached via the
// TENANT_DOMAINS env-var map). Handle is chosen during onboarding and is
// immutable afterwards — it's part of the user's identity.
//
// `email` is the auth identifier; the allowlist still gates who can sign in.

import type { VoiceVizKey } from "@/lib/voice-viz-variants";

export type User = {
  id: string;
  email: string;
  /** URL slug, lowercase alphanumeric + hyphens. Immutable. Empty until onboarding completes. */
  handle: string;
  /** Free-form display name shown on the user's site and in the reader. */
  displayName: string;
  /**
   * Index into PROFILE_MARK_VARIANTS — the animated mark we render where
   * other products would show a profile photo. Optional for back-compat with
   * users created before profile marks shipped (treated as variant 0).
   */
  profileMark?: number;
  /**
   * Per-user rendering preferences. The instance ships strong primitives
   * (Stream / Letter / Library / Inventory) and a curated set of "modes" for
   * how each surface renders them. The user picks. Open-shape so adding a
   * new surface later is one field, not a migration. See lib/preferences.ts
   * for the canonical defaults + valid values per surface.
   */
  preferences?: UserPreferences;
  /**
   * ISO timestamp of the last daily digest email successfully sent to
   * this user. Server-managed state, not a preference — the cron uses
   * it to dedupe (don't send twice within ~20h) and to compute the
   * window of "what's new since last digest." Absent = never sent one.
   */
  lastDigestAt?: string;
  createdAt: string;
};

export type UserPreferences = {
  /** Mode for the reader feed at /reader. */
  readerLayout?: ReaderLayout;
  /** Mode for the inventory detail page gallery. */
  galleryLayout?: GalleryLayout;
  /**
   * Which visualizer draws this user's voice notes. Unlike the layout
   * preferences above — which control how *you* see other people's posts —
   * this one travels with the post: it's the author's signature, so a voice
   * note looks the same on their page, in a friend's reader, and in the
   * digest. See lib/voice-viz-variants.ts for the curated set.
   */
  voiceViz?: VoiceVizKey;
  /**
   * Who can view this user's tenant page + detail pages + RSS feed.
   * - `public`: anyone with the URL. RSS is public.
   * - `friends`: only signed-in users on the instance. RSS 404s.
   * - `private`: only the owner. Everything 404s to anyone else.
   *
   * When unset, `lib/tenant-visibility.defaultSitePrivacy(email)` picks
   * a default: the host defaults to `public` (their tenant is the public
   * face of the instance); everyone else defaults to `friends` so a
   * random URL guess doesn't expose a friend's site.
   */
  sitePrivacy?: SitePrivacy;
  /**
   * Whether to receive the daily digest email. `daily` = one email a
   * day if friends actually posted; `off` = never. Default (unset) =
   * `daily`. Opt-out, not opt-in, because friends who join Nearstream
   * are explicitly asking to hear from other friends — a summary
   * matches that intent. Emails are only sent when there IS activity,
   * so a quiet day = no email.
   */
  emailDigest?: EmailDigestFrequency;
};

export const READER_LAYOUTS = ["default", "broadsheet"] as const;
export type ReaderLayout = (typeof READER_LAYOUTS)[number];

export function isReaderLayout(value: unknown): value is ReaderLayout {
  return (
    typeof value === "string" &&
    (READER_LAYOUTS as readonly string[]).includes(value)
  );
}

export const GALLERY_LAYOUTS = ["contact-sheet", "stack"] as const;
export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number];

export function isGalleryLayout(value: unknown): value is GalleryLayout {
  return (
    typeof value === "string" &&
    (GALLERY_LAYOUTS as readonly string[]).includes(value)
  );
}

export const SITE_PRIVACY = ["public", "friends", "private"] as const;
export type SitePrivacy = (typeof SITE_PRIVACY)[number];

export function isSitePrivacy(value: unknown): value is SitePrivacy {
  return (
    typeof value === "string" &&
    (SITE_PRIVACY as readonly string[]).includes(value)
  );
}

export const EMAIL_DIGEST_FREQUENCIES = ["daily", "off"] as const;
export type EmailDigestFrequency = (typeof EMAIL_DIGEST_FREQUENCIES)[number];

export function isEmailDigestFrequency(value: unknown): value is EmailDigestFrequency {
  return (
    typeof value === "string" &&
    (EMAIL_DIGEST_FREQUENCIES as readonly string[]).includes(value)
  );
}

export type NewUser = Pick<User, "email">;

/** Minimal validator: 2–32 chars, lowercase letters / digits / hyphens, can't start or end with hyphen. */
export function isValidHandle(value: string): boolean {
  if (typeof value !== "string") return false;
  if (value.length < 2 || value.length > 32) return false;
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value)) return false;
  // Reserve a small set of paths that would collide with instance routes.
  const reserved = new Set([
    "api",
    "auth",
    "login",
    "logout",
    "signup",
    "onboarding",
    "welcome",
    "studio",
    "reader",
    "friends",
    "settings",
    "design",
    "tenant",
    "about",
    "manifesto",
    "privacy",
    "terms",
    "support",
    "request-access",
    "invite",
    "rss",
    "rss.xml",
    "favicon.ico",
    "robots.txt",
    "sitemap.xml",
  ]);
  return !reserved.has(value);
}
