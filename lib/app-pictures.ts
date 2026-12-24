// Posting a picture from the app (docs/app/API.md §5a) — the same write the
// web's POST /api/inventory does, plus `clientId` idempotency so a retry
// after a dropped connection can't post the picture twice.
//
// The clientId → picture index lives at users/{userId}/picture-clients/{clientId}
// and stores the slug (frozen at publish time). Like the Stream index (lib/app-stream.ts) it
// outlives a deleted picture, so a late retry can't bring it back.

import { revalidatePath } from "next/cache";
import { jsonCollection } from "@/lib/json-collection";
import { inventoryStore } from "@/lib/inventory-store";
import { announceNew } from "@/lib/sharing";
import { slugify, type InventoryImage, type InventoryItem } from "@/schemas/inventory";
import type { Visibility } from "@/schemas/visibility";
import type { User } from "@/schemas/user";

type ClientIndexRow = { slug: string; createdAt: string };
const clientIndex = jsonCollection<ClientIndexRow>("app-picture-clients");
const indexPath = (userId: string, clientId: string) => `users/${userId}/picture-clients/${clientId}`;

export type NewPicture = {
  clientId: string;
  title: string;
  images: InventoryImage[];
  visibility: Visibility;
};

export type PostPictureResult =
  | { kind: "created"; item: InventoryItem }
  | { kind: "existing"; item: InventoryItem }
  | { kind: "deleted" }
  | { kind: "title_taken" };

const inFlight = new Map<string, Promise<PostPictureResult>>();

export function postPicture(user: User, input: NewPicture): Promise<PostPictureResult> {
  const key = `${user.id}|${input.clientId}`;
  const running = inFlight.get(key);
  if (running) return running;
  const p = doPost(user, input).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

async function doPost(user: User, input: NewPicture): Promise<PostPictureResult> {
  const path = indexPath(user.id, input.clientId);
  const seen = await clientIndex.get(path);
  if (seen) {
    const item = await inventoryStore.getBySlug(user.id, seen.slug);
    return item ? { kind: "existing", item } : { kind: "deleted" };
  }

  if (await inventoryStore.getBySlug(user.id, slugify(input.title))) {
    return { kind: "title_taken" };
  }

  const item = await inventoryStore.add(user.id, {
    title: input.title,
    // Mirrors images[0] into the legacy field, as the web route does.
    image: input.images[0],
    images: input.images,
    visibility: input.visibility,
  });
  await clientIndex.put(path, { slug: item.slug, createdAt: item.publishedAt });
  afterPictureChange(user, item);
  return { kind: "created", item };
}

/** What the web route does after a post: ring friends (a private picture
 *  is in no feed) and drop the cached pages that list it. */
function afterPictureChange(user: User, item: InventoryItem): void {
  if (user.handle && (item.visibility ?? "public") !== "private") announceNew(user);
  const handle = user.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/library`);
  revalidatePath(`/${handle}/library/inventory`);
  revalidatePath(`/${handle}/library/inventory/${item.slug}`);
  revalidatePath(`/${handle}/rss.xml`);
}
