// Deleting one of your posts from the app (docs/app/API.md §5e), whatever
// its kind: the same deletes the web's routes make, so the stores remove
// the media (photos, thumbnails, audio, covers, essay images) as they do
// there. Friends are rung so their next fetch drops it (PROTOCOL.md §1:
// delete means gone).

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { store } from "@/lib/store";
import { inventoryStore } from "@/lib/inventory-store";
import { musicStore } from "@/lib/music-store";
import { essayStore } from "@/lib/essay-store";
import { deleteEssayImages } from "@/lib/essay-images";
import { afterStreamChange } from "@/lib/app-stream";
import { announceNew } from "@/lib/sharing";
import { visibilityOf } from "@/schemas/visibility";
import type { User } from "@/schemas/user";

/** True when a post with this store id was found and deleted. */
export async function deletePost(user: User, id: string): Promise<boolean> {
  const entry = await store.getById(user.id, id);
  if (entry) {
    await store.delete(user.id, id);
    afterStreamChange(user, entry);
    return true;
  }

  const handle = user.handle ?? "";
  const picture = (await inventoryStore.list(user.id)).find((i) => i.id === id);
  if (picture) {
    await inventoryStore.deleteBySlug(user.id, picture.slug);
    afterLibraryChange(user, visibilityOf(picture), [`/${handle}/library/inventory`, `/${handle}/library/inventory/${picture.slug}`]);
    return true;
  }

  const track = (await musicStore.list(user.id)).find((t) => t.id === id);
  if (track) {
    await musicStore.deleteBySlug(user.id, track.slug);
    afterLibraryChange(user, visibilityOf(track), [`/${handle}/library/music`, `/${handle}/library/music/${track.slug}`]);
    return true;
  }

  const essay = (await essayStore.list(user.id)).find((e) => e.id === id);
  if (essay) {
    const deleted = await essayStore.deleteBySlug(user.id, essay.slug);
    if (deleted && essay.images?.length) after(() => deleteEssayImages(essay.images ?? []));
    afterLibraryChange(user, visibilityOf(essay), [`/${handle}/library/${essay.slug}`]);
    return true;
  }

  return false;
}

function afterLibraryChange(user: User, visibility: string, paths: string[]): void {
  if (user.handle && visibility !== "private") announceNew(user);
  const handle = user.handle ?? "";
  for (const path of [`/${handle}`, `/${handle}/library`, ...paths, `/${handle}/rss.xml`]) revalidatePath(path);
}
