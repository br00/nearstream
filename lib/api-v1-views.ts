// The JSON shapes of the app API (docs/app/API.md). Every v1 response is
// built here, from store rows, so there is one place to check that no
// key URL or key token ever leaves the server: Sources' `feedUrl` (a key
// URL for key friends) and ShareKey `token` are never read below except
// to derive an opaque HMAC id.

import { createHmac } from "node:crypto";
import { addressOf, instanceUrl, normalizeAddress, siteUrlFor } from "@/lib/protocol";
import { toId } from "@/lib/api-v1";
import { feedImagesOf, type FeedEntry } from "@/schemas/feed-entry";
import type { Source } from "@/schemas/source";
import type { StreamEntry } from "@/schemas/stream";
import type { User } from "@/schemas/user";
import type { PendingShare, ShareKey } from "@/lib/share-store";
import { namesakeOf } from "@/lib/sharing";
import { visibilityOf } from "@/schemas/visibility";
import type { Letter } from "@/schemas/letter";
import { normalizeProfileMark } from "@/lib/profile-mark-variants";
import type { InviteRow } from "@/lib/invites";
import { imagesOf, type InventoryItem } from "@/schemas/inventory";
import type { MusicTrack } from "@/schemas/music";
import type { Essay } from "@/schemas/essay";
import { htmlToMarkdown } from "@/lib/html-markdown";

// ─── me ──────────────────────────────────────────────────────────────

export type MeView = {
  id: string;
  handle: string | null;
  name: string | null;
  address: string | null;
  siteUrl: string | null;
};

export function meView(user: User): MeView {
  if (!user.handle) {
    return { id: toId("u", user.id), handle: null, name: user.displayName || null, address: null, siteUrl: null };
  }
  return {
    id: toId("u", user.id),
    handle: user.handle,
    name: user.displayName || user.handle,
    address: addressOf(user),
    siteUrl: siteUrlFor(user),
  };
}

// ─── lines ───────────────────────────────────────────────────────────

export type LineView = {
  id: string;
  clientId?: string;
  text: string;
  tag: string;
  visibility: string;
  publishedAt: string;
};

export function lineView(entry: StreamEntry): LineView {
  return {
    id: toId("ln", entry.id),
    ...(entry.clientId ? { clientId: entry.clientId } : {}),
    text: entry.text,
    tag: entry.tag,
    visibility: visibilityOf(entry),
    publishedAt: entry.publishedAt,
  };
}

// ─── sites ───────────────────────────────────────────────────────────

export type PersonView = {
  id: string;
  handle: string;
  name: string;
  address: string;
  siteUrl: string;
  mark: number;
};

export function personView(user: User): PersonView {
  return {
    id: toId("u", user.id),
    handle: user.handle,
    name: user.displayName || user.handle,
    address: addressOf(user),
    siteUrl: siteUrlFor(user),
    mark: normalizeProfileMark(user.profileMark),
  };
}

export type AuthorView = Pick<PersonView, "id" | "name" | "address" | "mark">;

export function authorView(user: User): AuthorView {
  const { id, name, address, mark } = personView(user);
  return { id, name, address, mark };
}

export function nowView(letter: Letter) {
  return { body: letter.body, updatedAt: letter.updatedAt };
}

export function isLine(entry: StreamEntry): boolean {
  return !entry.audio && entry.text.trim().length > 0;
}

export function linePostView(entry: StreamEntry, author: AuthorView) {
  return {
    id: toId("po", entry.id),
    kind: "line",
    group: "stream",
    author,
    publishedAt: entry.publishedAt,
    visibility: visibilityOf(entry),
    mode: entry.tag,
    text: entry.text.trim(),
  };
}

export function isVoice(entry: StreamEntry): boolean {
  return !!entry.audio;
}

export function voicePostView(entry: StreamEntry, author: AuthorView) {
  const audio = entry.audio!;
  const caption = entry.text.trim();
  return {
    id: toId("po", entry.id),
    kind: "voice",
    group: "stream",
    author,
    publishedAt: entry.publishedAt,
    visibility: visibilityOf(entry),
    mode: entry.tag,
    ...(caption ? { caption } : {}),
    audio: { url: mediaUrl(audio.key), mime: audio.mime, durationMs: audio.durationMs },
  };
}

export function picturePostView(item: InventoryItem, author: AuthorView, siteUrl: string) {
  const images = imagesOf(item).map((img) => ({
    url: mediaUrl(img.key),
    ...(img.thumbKey ? { thumbUrl: mediaUrl(img.thumbKey) } : {}),
    ...(img.width ? { width: img.width } : {}),
    ...(img.height ? { height: img.height } : {}),
  }));
  return {
    id: toId("po", item.id),
    kind: "picture",
    group: "library",
    author,
    publishedAt: item.publishedAt,
    visibility: visibilityOf(item),
    title: item.title,
    images,
    url: `${siteUrl}/library/inventory/${item.slug}`,
  };
}

export function trackPostView(track: MusicTrack, author: AuthorView, siteUrl: string) {
  return {
    id: toId("po", track.id),
    kind: "track",
    group: "library",
    author,
    publishedAt: track.publishedAt,
    visibility: visibilityOf(track),
    title: track.title,
    ...(track.artist ? { artist: track.artist } : {}),
    audio: {
      url: mediaUrl(track.audio.key),
      mime: track.audio.mime,
      ...(track.audio.durationMs ? { durationMs: track.audio.durationMs } : {}),
    },
    ...(track.cover
      ? {
          cover: {
            url: mediaUrl(track.cover.key),
            ...(track.cover.thumbKey ? { thumbUrl: mediaUrl(track.cover.thumbKey) } : {}),
          },
        }
      : {}),
    url: `${siteUrl}/library/music/${track.slug}`,
  };
}

/** Your essay as stored: Markdown, with the relative `/api/media/` image
 *  links made absolute so the app can load them. `excerpt` is its first
 *  words as plain text, for a card. */
export function essayPostView(essay: Essay, author: AuthorView, siteUrl: string) {
  const body = essay.body.replace(/\]\(\/api\/media\//g, `](${instanceUrl()}/api/media/`);
  return {
    id: toId("po", essay.id),
    kind: "essay",
    group: "library",
    author,
    publishedAt: essay.publishedAt,
    visibility: visibilityOf(essay),
    title: essay.title,
    excerpt: excerptOf(essay.body),
    body,
    url: `${siteUrl}/library/${essay.slug}`,
  };
}

function excerptOf(markdown: string): string {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/^\s*(#+|>|[-+]|\d+\.)\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > EXCERPT_CHARS ? `${text.slice(0, EXCERPT_CHARS).trimEnd()}…` : text;
}

const EXCERPT_CHARS = 200;

/** Media keys are unguessable, so the owner's own media is served from the
 *  instance directly; friends reach friends-only media through key feeds. */
function mediaUrl(key: string): string {
  return `${instanceUrl()}/api/media/${key}`;
}

// ─── friends ─────────────────────────────────────────────────────────

export type FriendView = { id: string; name: string; address?: string };

/** A friend's address: the protocol address for key friends, otherwise
 *  derived from their homepage. Never from `feedUrl`, which for a key
 *  friend *is* the key. Absent for a hand-added feed with no homepage. */
function sourceAddress(source: Source): string | undefined {
  if (source.address) return source.address;
  if (source.siteUrl) return normalizeAddress(source.siteUrl) ?? undefined;
  return undefined;
}

export function friendView(source: Source): FriendView {
  const address = sourceAddress(source);
  return { id: toId("fr", source.id), name: source.name, ...(address ? { address } : {}) };
}

/** Opaque, stable id for a key you issued — an HMAC of the token under
 *  the server secret, so the id can't be turned back into the key. */
export function sharingId(token: string): string {
  const secret = process.env.AUTH_SECRET ?? "";
  const mac = createHmac("sha256", secret).update(`app-sharing-id:${token}`).digest("base64url");
  return toId("sh", mac.slice(0, 22));
}

export function sharingView(key: ShareKey) {
  return {
    id: sharingId(key.token),
    name: key.friendName,
    address: key.friendAddress,
    since: key.createdAt,
  };
}

/** `namesake`: a friend you already read under this name at another
 *  address (lib/sharing.ts `namesakeOf`), or null. The app shows it as a
 *  warning on the share. */
export function pendingView(p: PendingShare, sources: Source[]) {
  return {
    id: toId("pd", p.id),
    name: p.fromName,
    address: p.fromAddress,
    receivedAt: p.receivedAt,
    namesake: namesakeOf(p, sources),
  };
}

// ─── reader ──────────────────────────────────────────────────────────

function plainText(html: string | undefined): string | undefined {
  if (!html) return undefined;
  const text = html
    .replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  return text.length > 0 ? text : undefined;
}

export function readerItemView(entry: FeedEntry, source: Source) {
  const images = feedImagesOf(entry).map((img) => ({
    url: img.url,
    ...(img.thumbUrl ? { thumbUrl: img.thumbUrl } : {}),
    ...(img.width ? { width: img.width } : {}),
    ...(img.height ? { height: img.height } : {}),
  }));
  // Essays are long-form HTML; the app shows the excerpt and opens `url`.
  const text = entry.type === "essay" ? undefined : plainText(entry.body);
  return {
    id: toId("fe", entry.id),
    kind: entry.type,
    publishedAt: entry.publishedAt,
    url: entry.url,
    visibility: entry.visibility === "friends" ? "friends" : "public",
    friend: friendView(source),
    ...(entry.title ? { title: entry.title } : {}),
    ...(entry.excerpt ? { excerpt: entry.excerpt } : {}),
    ...(text ? { text } : {}),
    ...(entry.type === "essay" && entry.body ? { body: htmlToMarkdown(entry.body) } : {}),
    ...(images.length > 0 ? { images } : {}),
    ...(entry.audio
      ? {
          audio: {
            url: entry.audio.url,
            mime: entry.audio.mime,
            ...(entry.audio.durationMs ? { durationMs: entry.audio.durationMs } : {}),
          },
        }
      : {}),
    ...(entry.track
      ? {
          track: {
            title: entry.track.title,
            ...(entry.track.artist ? { artist: entry.track.artist } : {}),
            ...(entry.track.durationMs ? { durationMs: entry.track.durationMs } : {}),
            ...(entry.track.coverUrl ? { coverUrl: entry.track.coverUrl } : {}),
          },
        }
      : {}),
  };
}

// ─── invites ─────────────────────────────────────────────────────────

export type InviteView = {
  code: string;
  url: string;
  createdAt: string;
  expiresAt: string;
  status: "open" | "joined" | "expired";
  joined: { name: string; address: string | null; alreadyMember: boolean } | null;
};

/** `joinedUser` is whoever the invite let in, once they exist. */
export function inviteView(row: InviteRow, joinedUser: User | null): InviteView {
  const status = row.usedBy ? "joined" : Date.parse(row.expiresAt) > Date.now() ? "open" : "expired";
  return {
    code: row.code,
    url: `${instanceUrl()}/invite/${row.code}`,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    status,
    joined:
      status === "joined" && joinedUser
        ? {
            name: joinedUser.displayName || joinedUser.handle || "",
            address: joinedUser.handle ? addressOf(joinedUser) : null,
            alreadyMember: row.alreadyMember === true,
          }
        : null,
  };
}
