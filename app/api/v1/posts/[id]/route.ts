// DELETE /api/v1/posts/{id} — delete one of your posts, any kind
// (docs/app/API.md §5e).

import { deletePost } from "@/lib/app-delete";
import { fromId, noContent, notFound, requireUser, v1 } from "@/lib/api-v1";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = v1(async (request: Request, { params }: Ctx) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const raw = fromId("po", (await params).id);
  if (!raw || !(await deletePost(auth.user, raw))) return notFound("No such post.");
  return noContent();
});
