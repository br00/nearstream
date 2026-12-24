// The files a music track is posted with — one set of rules for the web
// form (POST /api/music) and the app (POST /api/v1/music).

import { MUSIC_MAX_BYTES, type MusicAudio, type MusicCover } from "@/schemas/music";
import { isAllowedMusicAudioType, isAllowedContentType } from "@/lib/media-store";

export function validateAudio(value: unknown): MusicAudio | string {
  if (!value || typeof value !== "object") return "audio is required";
  const { key, mime, sizeBytes, durationMs } = value as Record<string, unknown>;

  if (
    typeof key !== "string" ||
    key.length === 0 ||
    key.includes("/") ||
    key.includes("..")
  ) {
    return "audio.key is invalid";
  }
  if (!isAllowedMusicAudioType(mime)) {
    return "audio.mime is not an allowed audio type";
  }
  if (
    typeof sizeBytes !== "number" ||
    sizeBytes <= 0 ||
    !Number.isFinite(sizeBytes)
  ) {
    return "audio.sizeBytes is invalid";
  }
  // Re-check the cap the browser already enforced. The presigned PUT can't
  // police its own body size, so this is the authoritative check.
  if (sizeBytes > MUSIC_MAX_BYTES) {
    return `audio file is too large (max ${Math.round(MUSIC_MAX_BYTES / 1024 / 1024)}MB)`;
  }

  const out: MusicAudio = { key, mime, sizeBytes };

  if (durationMs !== undefined && durationMs !== null) {
    // A file the browser couldn't fully decode reports Infinity or NaN;
    // treat that as "unknown" rather than rejecting an otherwise fine
    // upload, and let the player read duration from the element instead.
    if (
      typeof durationMs === "number" &&
      Number.isFinite(durationMs) &&
      durationMs > 0
    ) {
      out.durationMs = Math.round(durationMs);
    }
  }

  return out;
}

export function validateCover(value: unknown): MusicCover | undefined | string {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") return "cover is invalid";
  const { key, contentType, sizeBytes, thumbKey, width, height } =
    value as Record<string, unknown>;

  if (
    typeof key !== "string" ||
    key.length === 0 ||
    key.includes("/") ||
    key.includes("..")
  ) {
    return "cover.key is invalid";
  }
  if (!isAllowedContentType(contentType)) {
    return "cover.contentType is not allowed";
  }
  if (
    typeof sizeBytes !== "number" ||
    sizeBytes <= 0 ||
    !Number.isFinite(sizeBytes)
  ) {
    return "cover.sizeBytes is invalid";
  }

  const out: MusicCover = { key, contentType, sizeBytes };

  if (thumbKey !== undefined && thumbKey !== null) {
    if (
      typeof thumbKey !== "string" ||
      thumbKey.length === 0 ||
      thumbKey.includes("/") ||
      thumbKey.includes("..")
    ) {
      return "cover.thumbKey is invalid";
    }
    out.thumbKey = thumbKey;
  }
  if (width !== undefined && width !== null) {
    if (typeof width !== "number" || width <= 0 || !Number.isFinite(width)) {
      return "cover.width is invalid";
    }
    out.width = Math.round(width);
  }
  if (height !== undefined && height !== null) {
    if (typeof height !== "number" || height <= 0 || !Number.isFinite(height)) {
      return "cover.height is invalid";
    }
    out.height = Math.round(height);
  }

  return out;
}
