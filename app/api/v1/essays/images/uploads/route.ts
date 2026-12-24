// POST /api/v1/essays/images/uploads — a signed PUT URL for one image in an
// essay, plus what the essay needs to use it: `src` to put in the Markdown
// and a `token` to send with the essay so the server keeps the image
// (docs/app/API.md §5d). `url` is `src` made absolute, for the app's preview.

import { mediaStore } from "@/lib/media-store";
import { essayImageSrc, signEssayImage } from "@/lib/essay-images";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { instanceUrl } from "@/lib/protocol";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { contentType } = body;
  if (typeof contentType !== "string" || !IMAGE_TYPES.includes(contentType)) {
    return invalid("contentType", "contentType must be image/jpeg, image/png, image/webp or image/gif.");
  }
  if (!mediaStore) {
    return apiError(503, "server", "This server has no media storage set up.");
  }
  const { uploadUrl, key, expiresInSeconds } = await mediaStore.getUploadUrl(contentType);
  const src = essayImageSrc(key);
  return ok({
    upload: { uploadUrl, key, contentType },
    src,
    url: `${instanceUrl()}${src}`,
    token: await signEssayImage(auth.user.id, key),
    expiresInSeconds,
  });
});
