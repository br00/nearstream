// POST /api/v1/music — post a track whose files are already uploaded
// (POST /music/uploads). Same `clientId` twice → the first track, 200.

import { isClientIdShaped } from "@/lib/app-stream";
import { postTrack } from "@/lib/app-music";
import { validateAudio, validateCover } from "@/lib/music-files";
import { authorView, trackPostView } from "@/lib/api-v1-views";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { siteUrlFor } from "@/lib/protocol";
import { slugify } from "@/schemas/music";
import { isVisibility } from "@/schemas/visibility";

const MAX_TITLE = 200;
const MAX_ARTIST = 200;

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { clientId, title, artist, audio, cover, visibility = "public" } = body;
  if (!isClientIdShaped(clientId)) {
    return invalid("clientId", "clientId must be 1–64 characters of A–Z, a–z, 0–9, - or _.");
  }
  const trimmed = typeof title === "string" ? title.trim() : "";
  if (!trimmed) return invalid("title", "title is required.");
  if (trimmed.length > MAX_TITLE) return invalid("title", `title is longer than ${MAX_TITLE} characters.`);
  if (slugify(trimmed).length === 0) return invalid("title", "title must contain at least one letter or number.");
  if (artist !== undefined && artist !== null && typeof artist !== "string") {
    return invalid("artist", "artist must be a string.");
  }
  const trimmedArtist = typeof artist === "string" ? artist.trim() : "";
  if (trimmedArtist.length > MAX_ARTIST) return invalid("artist", `artist is longer than ${MAX_ARTIST} characters.`);
  const validAudio = validateAudio(audio);
  if (typeof validAudio === "string") return invalid("audio", validAudio);
  const validCover = validateCover(cover);
  if (typeof validCover === "string") return invalid("cover", validCover);
  if (!isVisibility(visibility)) {
    return invalid("visibility", "visibility must be public, friends or private.");
  }

  const result = await postTrack(auth.user, {
    clientId,
    title: trimmed,
    ...(trimmedArtist ? { artist: trimmedArtist } : {}),
    audio: validAudio,
    ...(validCover ? { cover: validCover } : {}),
    visibility,
  });
  switch (result.kind) {
    case "deleted":
      return apiError(409, "conflict", "The track with this clientId was deleted.");
    case "title_taken":
      return invalid("title", "You already have a track with this title.");
    case "created":
    case "existing":
      return ok(
        trackPostView(result.track, authorView(auth.user), siteUrlFor(auth.user)),
        result.kind === "created" ? 201 : 200,
      );
  }
});
