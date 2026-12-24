// Posting a music track from the app (docs/app/API.md §5c) — the same write
// the web's POST /api/music does, plus `clientId` idempotency so a retry
// after a dropped connection can't post the track twice.
//
// The clientId → track index lives at users/{userId}/music-clients/{clientId}
// and stores the slug (frozen at publish time). Like the Stream index
// (lib/app-stream.ts) it outlives a deleted track, so a late retry can't
// bring it back.

import { revalidatePath } from "next/cache";
import { jsonCollection } from "@/lib/json-collection";
import { musicStore } from "@/lib/music-store";
import { announceNew } from "@/lib/sharing";
import { slugify, type MusicAudio, type MusicCover, type MusicTrack } from "@/schemas/music";
import type { Visibility } from "@/schemas/visibility";
import type { User } from "@/schemas/user";

type ClientIndexRow = { slug: string; createdAt: string };
const clientIndex = jsonCollection<ClientIndexRow>("app-music-clients");
const indexPath = (userId: string, clientId: string) => `users/${userId}/music-clients/${clientId}`;

export type NewAppTrack = {
  clientId: string;
  title: string;
  artist?: string;
  audio: MusicAudio;
  cover?: MusicCover;
  visibility: Visibility;
};

export type PostTrackResult =
  | { kind: "created"; track: MusicTrack }
  | { kind: "existing"; track: MusicTrack }
  | { kind: "deleted" }
  | { kind: "title_taken" };

const inFlight = new Map<string, Promise<PostTrackResult>>();

export function postTrack(user: User, input: NewAppTrack): Promise<PostTrackResult> {
  const key = `${user.id}|${input.clientId}`;
  const running = inFlight.get(key);
  if (running) return running;
  const p = doPost(user, input).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

async function doPost(user: User, input: NewAppTrack): Promise<PostTrackResult> {
  const path = indexPath(user.id, input.clientId);
  const seen = await clientIndex.get(path);
  if (seen) {
    const track = await musicStore.getBySlug(user.id, seen.slug);
    return track ? { kind: "existing", track } : { kind: "deleted" };
  }
  if (await musicStore.getBySlug(user.id, slugify(input.title))) {
    return { kind: "title_taken" };
  }

  const track = await musicStore.add(user.id, {
    title: input.title,
    ...(input.artist ? { artist: input.artist } : {}),
    audio: input.audio,
    ...(input.cover ? { cover: input.cover } : {}),
    visibility: input.visibility,
  });
  await clientIndex.put(path, { slug: track.slug, createdAt: track.publishedAt });
  if (user.handle && (track.visibility ?? "public") !== "private") announceNew(user);
  const handle = user.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/library`);
  revalidatePath(`/${handle}/library/music`);
  revalidatePath(`/${handle}/library/music/${track.slug}`);
  revalidatePath(`/${handle}/rss.xml`);
  return { kind: "created", track };
}
