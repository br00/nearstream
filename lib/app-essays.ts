// Posting an essay from the app (docs/app/API.md §5d) — the same write the
// web's POST /api/essays does (image tokens settled against the body, the
// title as the page's address), plus `clientId` idempotency so a retry after
// a dropped connection can't post the essay twice.
//
// The clientId → essay index lives at users/{userId}/essay-clients/{clientId}
// and stores the slug. Like the other app indexes it outlives a deleted
// essay, so a late retry can't bring it back.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { jsonCollection } from "@/lib/json-collection";
import { essayStore } from "@/lib/essay-store";
import { deleteEssayImages, settleEssayImages, verifyEssayImageTokens } from "@/lib/essay-images";
import { announceNew } from "@/lib/sharing";
import { slugify, type Essay } from "@/schemas/essay";
import type { Visibility } from "@/schemas/visibility";
import type { User } from "@/schemas/user";

type ClientIndexRow = { slug: string; createdAt: string };
const clientIndex = jsonCollection<ClientIndexRow>("app-essay-clients");
const indexPath = (userId: string, clientId: string) => `users/${userId}/essay-clients/${clientId}`;

export type NewAppEssay = {
  clientId: string;
  title: string;
  body: string;
  visibility: Visibility;
  imageTokens: unknown[];
};

export type PostEssayResult =
  | { kind: "created"; essay: Essay }
  | { kind: "existing"; essay: Essay }
  | { kind: "deleted" }
  | { kind: "title_taken" };

const inFlight = new Map<string, Promise<PostEssayResult>>();

export function postEssay(user: User, input: NewAppEssay): Promise<PostEssayResult> {
  const key = `${user.id}|${input.clientId}`;
  const running = inFlight.get(key);
  if (running) return running;
  const p = doPost(user, input).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

async function doPost(user: User, input: NewAppEssay): Promise<PostEssayResult> {
  const path = indexPath(user.id, input.clientId);
  const seen = await clientIndex.get(path);
  if (seen) {
    const essay = await essayStore.getBySlug(user.id, seen.slug);
    return essay ? { kind: "existing", essay } : { kind: "deleted" };
  }
  if (await essayStore.getBySlug(user.id, slugify(input.title))) {
    return { kind: "title_taken" };
  }

  const uploaded = await verifyEssayImageTokens(user.id, input.imageTokens);
  const images = settleEssayImages([], uploaded, input.body);
  const essay = await essayStore.add(user.id, {
    title: input.title,
    body: input.body,
    visibility: input.visibility,
    images: images.keep,
  });
  after(() => deleteEssayImages(images.drop));
  await clientIndex.put(path, { slug: essay.slug, createdAt: essay.publishedAt });

  if (user.handle && input.visibility !== "private") announceNew(user);
  const handle = user.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/library`);
  revalidatePath(`/${handle}/library/${essay.slug}`);
  revalidatePath(`/${handle}/rss.xml`);
  return { kind: "created", essay };
}
