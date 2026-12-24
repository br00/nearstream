// POST /api/v1/essays — post a Markdown essay. Images are uploaded first
// (POST /essays/images/uploads) and referenced by their `src`; their tokens
// come with the essay. Same `clientId` twice → the first essay, 200.

import { isClientIdShaped } from "@/lib/app-stream";
import { postEssay } from "@/lib/app-essays";
import { authorView, essayPostView } from "@/lib/api-v1-views";
import { apiError, invalid, ok, readJsonObject, requireUser, v1 } from "@/lib/api-v1";
import { siteUrlFor } from "@/lib/protocol";
import { slugify } from "@/schemas/essay";
import { isVisibility } from "@/schemas/visibility";

const MAX_TITLE = 200;
const MAX_BODY = 50_000;

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;

  const { clientId, title, body: text, visibility = "public", imageTokens = [] } = body;
  if (!isClientIdShaped(clientId)) {
    return invalid("clientId", "clientId must be 1–64 characters of A–Z, a–z, 0–9, - or _.");
  }
  const trimmedTitle = typeof title === "string" ? title.trim() : "";
  if (!trimmedTitle) return invalid("title", "title is required.");
  if (trimmedTitle.length > MAX_TITLE) return invalid("title", `title is longer than ${MAX_TITLE} characters.`);
  if (slugify(trimmedTitle).length === 0) return invalid("title", "title must contain at least one letter or number.");
  const trimmedBody = typeof text === "string" ? text.trim() : "";
  if (!trimmedBody) return invalid("body", "body is required.");
  if (trimmedBody.length > MAX_BODY) return invalid("body", `body is longer than ${MAX_BODY} characters.`);
  if (!isVisibility(visibility)) {
    return invalid("visibility", "visibility must be public, friends or private.");
  }
  if (!Array.isArray(imageTokens)) return invalid("imageTokens", "imageTokens must be a list.");

  const result = await postEssay(auth.user, {
    clientId,
    title: trimmedTitle,
    body: trimmedBody,
    visibility,
    imageTokens,
  });
  switch (result.kind) {
    case "deleted":
      return apiError(409, "conflict", "The essay with this clientId was deleted.");
    case "title_taken":
      return invalid("title", "You already have an essay with this title.");
    case "created":
    case "existing":
      return ok(
        essayPostView(result.essay, authorView(auth.user), siteUrlFor(auth.user)),
        result.kind === "created" ? 201 : 200,
      );
  }
});
