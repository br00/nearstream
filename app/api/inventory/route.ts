import { revalidatePath } from "next/cache";
import { inventoryStore } from "@/lib/inventory-store";
import { slugify, isInventoryStatus } from "@/schemas/inventory";
import { isVisibility, type Visibility } from "@/schemas/visibility";
import type { NewInventoryItem } from "@/schemas/inventory";
import { validateImages } from "@/lib/inventory-images";
import { getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { tenantBase } from "@/lib/tenant-domains";
import { announceNew } from "@/lib/sharing";

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 50_000;
const STRING_FIELD_MAX = 200;

export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const items = await inventoryStore.list(session.userId);
  return Response.json({ items });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  const {
    title,
    image,
    images,
    description,
    dimensions,
    materials,
    edition,
    status,
    price,
    visibility: rawVisibility,
  } = body as Record<string, unknown>;

  const visibility: Visibility = isVisibility(rawVisibility)
    ? rawVisibility
    : "public";

  if (typeof title !== "string" || title.trim().length === 0) {
    return Response.json({ error: "title is required" }, { status: 400 });
  }
  if (title.length > TITLE_MAX) {
    return Response.json(
      { error: `title must be ${TITLE_MAX} characters or fewer` },
      { status: 400 },
    );
  }

  // Multi-image is the new shape (slice 33). Single `image` is still
  // accepted from any client that hasn't been updated; we normalize to
  // an array so the store sees one path. images[0] is the cover.
  const validatedImages = validateImages(images, image);
  if (typeof validatedImages === "string") {
    return Response.json({ error: validatedImages }, { status: 400 });
  }

  const trimmedTitle = title.trim();
  const slug = slugify(trimmedTitle);
  if (slug.length === 0) {
    return Response.json(
      { error: "title must contain at least one letter or number" },
      { status: 400 },
    );
  }
  const existing = await inventoryStore.getBySlug(session.userId, slug);
  if (existing) {
    return Response.json(
      {
        error: `an inventory item with the slug "${slug}" already exists — pick a different title`,
      },
      { status: 409 },
    );
  }

  const optionalString = (
    value: unknown,
    field: string,
  ): string | undefined | { error: string } => {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string") {
      return { error: `${field} must be a string` };
    }
    if (field === "description") {
      if (value.length > DESCRIPTION_MAX) {
        return {
          error: `description must be ${DESCRIPTION_MAX} characters or fewer`,
        };
      }
    } else if (value.length > STRING_FIELD_MAX) {
      return {
        error: `${field} must be ${STRING_FIELD_MAX} characters or fewer`,
      };
    }
    return value.trim() || undefined;
  };

  const fields: Record<string, string | undefined> = {};
  for (const [name, raw] of [
    ["description", description],
    ["dimensions", dimensions],
    ["materials", materials],
    ["edition", edition],
    ["price", price],
  ] as const) {
    const out = optionalString(raw, name);
    if (typeof out === "object" && out && "error" in out) {
      return Response.json({ error: out.error }, { status: 400 });
    }
    fields[name] = out;
  }

  let validatedStatus: NewInventoryItem["status"];
  if (status !== undefined && status !== null && status !== "") {
    if (!isInventoryStatus(status)) {
      return Response.json(
        { error: "status must be available, sold, or archived" },
        { status: 400 },
      );
    }
    validatedStatus = status;
  }

  const item = await inventoryStore.add(session.userId, {
    title: trimmedTitle,
    // Mirror images[0] into the legacy `image` field for one release so
    // any older read path that still touches `image` directly keeps
    // working. The read-side `imagesOf()` helper is the canonical path.
    image: validatedImages[0],
    images: validatedImages,
    description: fields.description,
    dimensions: fields.dimensions,
    materials: fields.materials,
    edition: fields.edition,
    status: validatedStatus,
    price: fields.price,
    visibility,
  });

  const user = await userStore.getById(session.userId);
  // Ring everyone you share with (PROTOCOL.md §6).
  if (user?.handle && visibility !== "private") announceNew(user);
  const handle = user?.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/library`);
  revalidatePath(`/${handle}/library/inventory`);
  revalidatePath(`/${handle}/library/inventory/${item.slug}`);
  revalidatePath(`/${handle}/rss.xml`);

  const redirectTo = `${tenantBase(handle)}/library/inventory/${item.slug}`;
  return Response.json({ item, redirectTo }, { status: 201 });
}
