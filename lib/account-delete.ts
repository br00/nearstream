// Deleting an account (docs/app/API.md §3, "Deleting your account"): everything this instance holds
// for one person, gone. Required by both app stores, and the protocol's
// "delete means gone" (PROTOCOL.md §1) applied to the whole site.
//
// Order matters only in one way: the user record goes last. If anything
// fails half-way, the person can still sign in and ask again, and the
// steps before it are all safe to repeat.
//
//   1. Friends stop reading: every key is revoked and rung. Friends on
//      this instance are also dropped directly (their Reader row, posts,
//      pending share), since a ring that arrives after step 6 meets a 404
//      rather than the 410 that tidies the friend row away.
//   2. People on this instance who shared with them revoke those keys and
//      forget their email on used invites.
//   3. Every post, through the stores' own deletes, so the media blobs
//      (photos, thumbnails, audio, covers, essay images) go too.
//   4. The Now letter, the Reader (sources and fetched posts), invites.
//   5. Every device signed out; the email leaves the allowlist and any
//      access request.
//   6. A sweep of `users/{id}/` for whatever the stores above don't own
//      (idempotency indexes, revoked keys, device and invite rows), then
//      the user record.
//
// Friends on other instances keep nothing past their next fetch: the ring
// makes it soon, and the 404 purges their copy (lib/feed-fetcher.ts).

import { revalidatePath } from "next/cache";
import { store as streamStore } from "@/lib/store";
import { inventoryStore } from "@/lib/inventory-store";
import { musicStore } from "@/lib/music-store";
import { essayStore } from "@/lib/essay-store";
import { deleteEssayImages } from "@/lib/essay-images";
import { letterStore } from "@/lib/letter-store";
import { sourceStore } from "@/lib/source-store";
import { feedEntryStore } from "@/lib/feed-entry-store";
import { shareStore } from "@/lib/share-store";
import { keyUrlFor, revoke } from "@/lib/sharing";
import { addressOf } from "@/lib/protocol";
import { listDevices, revokeDevice } from "@/lib/app-auth";
import { deleteInvitesOf, forgetInvitee } from "@/lib/invites";
import { allowlistStore } from "@/lib/allowlist-store";
import { accessRequestStore } from "@/lib/access-request-store";
import { userStore } from "@/lib/user-store";
import { jsonCollection } from "@/lib/json-collection";
import type { User } from "@/schemas/user";

// Every collection that keeps rows under `users/{id}/`. On R2 one sweep
// clears the lot; in memory (the lab) each keeps its own map.
const USER_COLLECTIONS = [
  "share-keys",
  "pending-shares",
  "app-devices",
  "invites",
  "app-line-clients",
  "app-picture-clients",
  "app-music-clients",
  "app-essay-clients",
];

export async function deleteAccount(user: User): Promise<void> {
  const keys = await shareStore.listKeys(user.id);
  for (const key of keys.filter((k) => !k.revokedAt)) await revoke(user, key.token);

  if (user.handle) {
    const keyUrls = new Set(keys.map((k) => keyUrlFor(user, k.token)));
    const address = addressOf(user);
    for (const other of await userStore.list()) {
      if (other.id === user.id) continue;
      await dropFromReader(other.id, keyUrls, address);
      for (const key of await shareStore.liveKeys(other.id)) {
        if (key.friendAddress === address) await shareStore.revokeKey(other.id, key.token);
      }
      await forgetInvitee(other.id, user.email);
    }
  } else {
    for (const other of await userStore.list()) {
      if (other.id !== user.id) await forgetInvitee(other.id, user.email);
    }
  }

  for (const entry of await streamStore.list(user.id)) await streamStore.delete(user.id, entry.id);
  for (const item of await inventoryStore.list(user.id)) await inventoryStore.deleteBySlug(user.id, item.slug);
  for (const track of await musicStore.list(user.id)) await musicStore.deleteBySlug(user.id, track.slug);
  for (const essay of await essayStore.list(user.id)) {
    await essayStore.deleteBySlug(user.id, essay.slug);
    if (essay.images?.length) await deleteEssayImages(essay.images);
  }
  await letterStore.delete(user.id);

  for (const source of await sourceStore.list(user.id)) {
    await feedEntryStore.deleteBySource(user.id, source.id);
    await sourceStore.delete(user.id, source.id);
  }
  for (const pending of await shareStore.listPending(user.id)) {
    await shareStore.deletePending(user.id, pending.id);
  }
  await deleteInvitesOf(user);

  for (const device of await listDevices(user.id)) await revokeDevice(user.id, device.id);
  await allowlistStore.remove(user.email);
  await accessRequestStore.deleteByEmail(user.email);

  for (const name of USER_COLLECTIONS) {
    await jsonCollection(name).deleteFolder(`users/${user.id}/`);
  }
  await userStore.delete(user.id);

  if (user.handle) revalidatePath(`/${user.handle}`, "layout");
}

async function dropFromReader(readerId: string, keyUrls: Set<string>, address: string): Promise<void> {
  for (const source of await sourceStore.list(readerId)) {
    if (!keyUrls.has(source.feedUrl)) continue;
    await feedEntryStore.deleteBySource(readerId, source.id);
    await sourceStore.delete(readerId, source.id);
  }
  for (const pending of await shareStore.listPending(readerId)) {
    if (pending.fromAddress === address) await shareStore.deletePending(readerId, pending.id);
  }
}
