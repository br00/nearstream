// POST /api/v1/pictures — post a picture whose images are already uploaded
// (POST /pictures/uploads). Same `clientId` twice → the first picture, 200.

import { isClientIdShaped } from "@/lib/app-stream";
import { postPicture } from "@/lib/app-pictures";
import { validateImages } from "@/lib/inventory-images";
import { authorView, picturePostView } from "@/lib/api-v1-views";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { siteUrlFor } from "@/lib/protocol";
import { slugify } from "@/schemas/inventory";
import { isVisibility } from "@/schemas/visibility";

const MAX_TITLE = 200;

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { clientId, title, images, visibility = "public" } = body;
  if (!isClientIdShaped(clientId)) {
    return invalid("clientId", "clientId must be 1–64 characters of A–Z, a–z, 0–9, - or _.");
  }
  const trimmed = typeof title === "string" ? title.trim() : "";
  if (!trimmed) return invalid("title", "title is required.");
  if (trimmed.length > MAX_TITLE) return invalid("title", `title is longer than ${MAX_TITLE} characters.`);
  if (slugify(trimmed).length === 0) {
    return invalid("title", "title must contain at least one letter or number.");
  }
  const validImages = validateImages(images);
  if (typeof validImages === "string") return invalid("images", validImages);
  if (!isVisibility(visibility)) {
    return invalid("visibility", "visibility must be public, friends or private.");
  }

  const result = await postPicture(auth.user, {
    clientId,
    title: trimmed,
    images: validImages,
    visibility,
  });
  switch (result.kind) {
    case "deleted":
      return apiError(409, "conflict", "The picture with this clientId was deleted.");
    case "title_taken":
      return invalid("title", "You already have a picture with this title.");
    case "created":
    case "existing": {
      const view = picturePostView(result.item, authorView(auth.user), siteUrlFor(auth.user));
      return ok(view, result.kind === "created" ? 201 : 200);
    }
  }
});
