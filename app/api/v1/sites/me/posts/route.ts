import { store } from "@/lib/store";
import { inventoryStore } from "@/lib/inventory-store";
import { musicStore } from "@/lib/music-store";
import { essayStore } from "@/lib/essay-store";
import { siteUrlFor } from "@/lib/protocol";
import { authorView, essayPostView, isLine, isVoice, linePostView, picturePostView, trackPostView, voicePostView } from "@/lib/api-v1-views";
import { ok, paginate, requireUser, v1 } from "@/lib/api-v1";
import { imagesOf } from "@/schemas/inventory";

export const GET = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const author = authorView(auth.user);
  const siteUrl = siteUrlFor(auth.user);
  const [entries, pictures, tracks, essays] = await Promise.all([
    store.list(auth.user.id),
    inventoryStore.list(auth.user.id),
    musicStore.list(auth.user.id),
    essayStore.list(auth.user.id),
  ]);
  const posts = [
    ...entries.filter(isLine).map((e) => linePostView(e, author)),
    ...entries.filter(isVoice).map((e) => voicePostView(e, author)),
    ...pictures.filter((p) => imagesOf(p).length > 0).map((p) => picturePostView(p, author, siteUrl)),
    ...tracks.map((t) => trackPostView(t, author, siteUrl)),
    ...essays.map((e) => essayPostView(e, author, siteUrl)),
  ];
  const page = paginate(new URL(request.url), posts, (p) => ({ t: p.publishedAt, id: p.id }));
  if (page instanceof Response) return page;
  return ok(page);
});
