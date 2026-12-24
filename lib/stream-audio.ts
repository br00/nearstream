// The voice-note attachment on a Stream entry (slice 39) — one rule for the
// web composer (POST /api/stream) and the app (POST /api/v1/voice).

import { isAllowedAudioType } from "@/lib/media-store";
import { VOICE_NOTE_MAX_MS, type StreamAudio } from "@/schemas/stream";

// Voice-note attachment parse (slice 39). All three fields must appear
// together or the audio is treated as absent. Returns:
//  - undefined  → no audio submitted
//  - StreamAudio → validated audio payload
//  - string     → validation error message
export function parseAudio(
  key: unknown,
  mime: unknown,
  durationRaw: unknown,
): StreamAudio | undefined | string {
  // "All absent" is a valid non-audio submission.
  if (
    (key === undefined || key === null || key === "") &&
    (mime === undefined || mime === null || mime === "") &&
    (durationRaw === undefined || durationRaw === null || durationRaw === "")
  ) {
    return undefined;
  }
  if (typeof key !== "string" || key.length === 0) {
    return "audio key is required when submitting audio";
  }
  if (!isAllowedAudioType(mime)) {
    return "audio mime must be audio/webm or audio/mp4";
  }
  // Form fields arrive as strings; JSON arrives as numbers.
  const duration =
    typeof durationRaw === "number"
      ? durationRaw
      : typeof durationRaw === "string"
        ? Number(durationRaw)
        : NaN;
  if (!Number.isFinite(duration) || duration <= 0) {
    return "audio duration is required (ms)";
  }
  if (duration > VOICE_NOTE_MAX_MS) {
    return `voice note too long (${Math.round(duration / 1000)}s > ${VOICE_NOTE_MAX_MS / 1000}s cap)`;
  }
  return { key, mime, durationMs: Math.round(duration) };
}
