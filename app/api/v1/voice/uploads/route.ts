// POST /api/v1/voice/uploads — one signed PUT URL for a voice note's
// recording. The app PUTs the bytes straight to storage, then posts
// /voice with the key (docs/app/API.md §5b).

import { mediaStore, isAllowedAudioType } from "@/lib/media-store";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { contentType } = body;
  if (!isAllowedAudioType(contentType)) {
    return invalid("contentType", "contentType must be audio/mp4 or audio/webm.");
  }
  if (!mediaStore) {
    return apiError(503, "server", "This server has no media storage set up.");
  }
  const { uploadUrl, key, expiresInSeconds } = await mediaStore.getUploadUrl(contentType);
  return ok({ upload: { uploadUrl, key, contentType }, expiresInSeconds });
});
