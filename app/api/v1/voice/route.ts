// POST /api/v1/voice — post a voice note whose recording is already
// uploaded (POST /voice/uploads). A voice note is a Stream entry with
// audio, so it shares the Lines' clientId index: same clientId twice →
// the first voice note, 200; a retry after delete → 409.

import { isClientIdShaped, postStreamEntry } from "@/lib/app-stream";
import { parseAudio } from "@/lib/stream-audio";
import { authorView, voicePostView } from "@/lib/api-v1-views";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { isModeTag } from "@/schemas/stream";
import { isVisibility } from "@/schemas/visibility";

const MAX_CAPTION = 5_000;

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { clientId, caption, tag, visibility = "public", audio } = body;
  if (!isClientIdShaped(clientId)) {
    return invalid("clientId", "clientId must be 1–64 characters of A–Z, a–z, 0–9, - or _.");
  }
  if (caption !== undefined && caption !== null && typeof caption !== "string") {
    return invalid("caption", "caption must be a string.");
  }
  const text = typeof caption === "string" ? caption.trim() : "";
  if (text.length > MAX_CAPTION) return invalid("caption", `caption is longer than ${MAX_CAPTION} characters.`);
  if (!isModeTag(tag)) return invalid("tag", "tag must be making, taking in or being.");
  if (!isVisibility(visibility)) {
    return invalid("visibility", "visibility must be public, friends or private.");
  }
  const recording = audio && typeof audio === "object" ? (audio as Record<string, unknown>) : {};
  const parsed = parseAudio(recording.key, recording.mime, recording.durationMs);
  if (parsed === undefined) return invalid("audio", "audio is required.");
  if (typeof parsed === "string") return invalid("audio", parsed);
  if (parsed.key.includes("/") || parsed.key.includes("..")) return invalid("audio", "audio key is invalid.");

  const result = await postStreamEntry(auth.user, { clientId, text, tag, visibility, audio: parsed });
  if (result.kind === "deleted") {
    return apiError(409, "conflict", "The voice note with this clientId was deleted.");
  }
  if (!result.entry.audio) {
    return apiError(409, "conflict", "This clientId was already used for a Line.");
  }
  return ok(voicePostView(result.entry, authorView(auth.user)), result.kind === "created" ? 201 : 200);
});
