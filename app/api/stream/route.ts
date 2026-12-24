import { revalidatePath } from "next/cache";
import { store } from "@/lib/store";
import {
  isModeTag,
  isLibraryLinkType,
  type LibraryLink,
} from "@/schemas/stream";
import { isVisibility, type Visibility } from "@/schemas/visibility";
import { parseAudio } from "@/lib/stream-audio";
import { getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { tenantBase } from "@/lib/tenant-domains";
import { announceNew } from "@/lib/sharing";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const entries = await store.list(session.userId);
  return Response.json({ entries });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") ?? "";

  let text: unknown;
  let tag: unknown;
  let rawLink: unknown;
  let rawVisibility: unknown;
  let rawAudioKey: unknown;
  let rawAudioMime: unknown;
  let rawAudioDurationMs: unknown;

  if (contentType.includes("application/json")) {
    const body = await request.json();
    text = body?.text;
    tag = body?.tag;
    rawLink = body?.link;
    rawVisibility = body?.visibility;
    rawAudioKey = body?.audioKey;
    rawAudioMime = body?.audioMime;
    rawAudioDurationMs = body?.audioDurationMs;
  } else {
    const form = await request.formData();
    text = form.get("text");
    tag = form.get("tag");
    rawLink = form.get("link");
    rawVisibility = form.get("visibility");
    rawAudioKey = form.get("audioKey");
    rawAudioMime = form.get("audioMime");
    rawAudioDurationMs = form.get("audioDurationMs");
  }

  const audio = parseAudio(rawAudioKey, rawAudioMime, rawAudioDurationMs);
  if (typeof audio === "string") {
    return Response.json({ error: audio }, { status: 400 });
  }

  // Text is required when there's no audio, and optional (as caption)
  // when there is. A voice note without any words is a valid post.
  const textStr = typeof text === "string" ? text.trim() : "";
  if (!audio && textStr.length === 0) {
    return Response.json({ error: "text is required" }, { status: 400 });
  }
  if (!isModeTag(tag)) {
    return Response.json({ error: "invalid mode" }, { status: 400 });
  }

  const link = parseLink(rawLink);
  if (typeof link === "string") {
    return Response.json({ error: link }, { status: 400 });
  }

  const visibility: Visibility = isVisibility(rawVisibility)
    ? rawVisibility
    : "public";

  const entry = await store.add(session.userId, {
    text: textStr,
    tag,
    link,
    visibility,
    audio,
  });

  const user = await userStore.getById(session.userId);
  // Ring everyone you share with (PROTOCOL.md §6). Private posts are in
  // no feed, so there's nothing to announce.
  if (user?.handle && visibility !== "private") announceNew(user);
  const handle = user?.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/stream`);
  revalidatePath(`/${handle}/rss.xml`);

  if (contentType.includes("application/json")) {
    return Response.json({ entry }, { status: 201 });
  }

  return Response.redirect(new URL(tenantBase(handle), request.url), 303);
}

// Accepts either a structured object (JSON) or a "type::slug" string (form).
// Returns the parsed LibraryLink, undefined for no link, or an error message string.
function parseLink(value: unknown): LibraryLink | undefined | string {
  if (value === undefined || value === null || value === "") return undefined;

  if (typeof value === "string") {
    const parts = value.split("::");
    if (parts.length !== 2) return "invalid link format";
    const [type, slug] = parts;
    if (!isLibraryLinkType(type)) return "invalid link type";
    if (slug.length === 0) return "invalid link slug";
    return { type, slug };
  }

  if (typeof value === "object") {
    const { type, slug } = value as Record<string, unknown>;
    if (!isLibraryLinkType(type)) return "invalid link type";
    if (typeof slug !== "string" || slug.length === 0) {
      return "invalid link slug";
    }
    return { type, slug };
  }

  return "invalid link";
}
