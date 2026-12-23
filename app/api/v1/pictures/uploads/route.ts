// POST /api/v1/pictures/uploads — signed PUT URLs for a picture's images:
// one for the image and one for its JPEG thumbnail, per image asked for.
// The app PUTs the bytes straight to storage, then posts /pictures with
// the keys (docs/app/API.md §5a).

import { mediaStore, isAllowedImageType } from "@/lib/media-store";
import { MAX_IMAGES } from "@/lib/inventory-images";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { images } = body;
  if (!Array.isArray(images) || images.length === 0) {
    return invalid("images", "images must list at least one image.");
  }
  if (images.length > MAX_IMAGES) {
    return invalid("images", `A picture has at most ${MAX_IMAGES} images.`);
  }
  const contentTypes: string[] = [];
  for (const image of images) {
    const contentType = image && typeof image === "object" ? (image as { contentType?: unknown }).contentType : undefined;
    if (!isAllowedImageType(contentType)) {
      return invalid("images", "Each image must be image/jpeg, image/png, image/webp or image/gif.");
    }
    contentTypes.push(contentType);
  }

  const store = mediaStore;
  if (!store) {
    return apiError(503, "server", "This server has no media storage set up.");
  }

  const signed = await Promise.all(
    contentTypes.map((contentType) =>
      Promise.all([store.getUploadUrl(contentType), store.getUploadUrl("image/jpeg")]).then(
        ([image, thumb]) => ({ contentType, image, thumb }),
      ),
    ),
  );
  return ok({
    uploads: signed.map(({ contentType, image, thumb }) => ({
      image: { uploadUrl: image.uploadUrl, key: image.key, contentType },
      thumb: { uploadUrl: thumb.uploadUrl, key: thumb.key, contentType: "image/jpeg" },
    })),
    expiresInSeconds: Math.min(...signed.flatMap(({ image, thumb }) => [image.expiresInSeconds, thumb.expiresInSeconds])),
  });
});
