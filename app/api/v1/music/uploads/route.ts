// POST /api/v1/music/uploads — signed PUT URLs for a track: one for the
// audio file and, when a cover is coming, one for the cover and one for its
// JPEG thumbnail (docs/app/API.md §5c).

import { mediaStore, isAllowedMusicAudioType } from "@/lib/media-store";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";

const COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const audio = contentTypeOf(body.audio);
  if (!isAllowedMusicAudioType(audio)) {
    return invalid("audio", "audio.contentType must be an audio type (mp3, m4a, aac, wav, flac, ogg or webm).");
  }
  const cover = body.cover === undefined || body.cover === null ? undefined : contentTypeOf(body.cover);
  if (cover !== undefined && (typeof cover !== "string" || !COVER_TYPES.includes(cover))) {
    return invalid("cover", "cover.contentType must be image/jpeg, image/png or image/webp.");
  }
  const store = mediaStore;
  if (!store) {
    return apiError(503, "server", "This server has no media storage set up.");
  }

  const audioUpload = await store.getUploadUrl(audio);
  const coverUploads = typeof cover === "string"
    ? await Promise.all([store.getUploadUrl(cover), store.getUploadUrl("image/jpeg")])
    : undefined;
  const slot = (signed: { uploadUrl: string; key: string }, contentType: string) => ({
    uploadUrl: signed.uploadUrl,
    key: signed.key,
    contentType,
  });
  return ok({
    audio: slot(audioUpload, audio),
    ...(coverUploads && typeof cover === "string"
      ? { cover: { image: slot(coverUploads[0], cover), thumb: slot(coverUploads[1], "image/jpeg") } }
      : {}),
    expiresInSeconds: audioUpload.expiresInSeconds,
  });
});

function contentTypeOf(value: unknown): unknown {
  return value && typeof value === "object" ? (value as { contentType?: unknown }).contentType : undefined;
}
