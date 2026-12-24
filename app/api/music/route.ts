import { revalidatePath } from "next/cache";
import { musicStore } from "@/lib/music-store";
import { slugify } from "@/schemas/music";
import { isVisibility, type Visibility } from "@/schemas/visibility";
import { validateAudio, validateCover } from "@/lib/music-files";
import { getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { tenantBase } from "@/lib/tenant-domains";
import { announceNew } from "@/lib/sharing";

const TITLE_MAX = 200;
const ARTIST_MAX = 200;
const DESCRIPTION_MAX = 50_000;

export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const tracks = await musicStore.list(session.userId);
  return Response.json({ tracks });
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
    artist,
    audio,
    cover,
    description,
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

  const validatedAudio = validateAudio(audio);
  if (typeof validatedAudio === "string") {
    return Response.json({ error: validatedAudio }, { status: 400 });
  }

  const validatedCover = validateCover(cover);
  if (typeof validatedCover === "string") {
    return Response.json({ error: validatedCover }, { status: 400 });
  }

  const trimmedTitle = title.trim();
  const slug = slugify(trimmedTitle);
  if (slug.length === 0) {
    return Response.json(
      { error: "title must contain at least one letter or number" },
      { status: 400 },
    );
  }
  const existing = await musicStore.getBySlug(session.userId, slug);
  if (existing) {
    return Response.json(
      {
        error: `a track with the slug "${slug}" already exists — pick a different title`,
      },
      { status: 409 },
    );
  }

  let validatedArtist: string | undefined;
  if (artist !== undefined && artist !== null && artist !== "") {
    if (typeof artist !== "string") {
      return Response.json({ error: "artist must be a string" }, { status: 400 });
    }
    if (artist.length > ARTIST_MAX) {
      return Response.json(
        { error: `artist must be ${ARTIST_MAX} characters or fewer` },
        { status: 400 },
      );
    }
    validatedArtist = artist.trim() || undefined;
  }

  let validatedDescription: string | undefined;
  if (description !== undefined && description !== null && description !== "") {
    if (typeof description !== "string") {
      return Response.json(
        { error: "description must be a string" },
        { status: 400 },
      );
    }
    if (description.length > DESCRIPTION_MAX) {
      return Response.json(
        { error: `description must be ${DESCRIPTION_MAX} characters or fewer` },
        { status: 400 },
      );
    }
    validatedDescription = description.trim() || undefined;
  }

  const track = await musicStore.add(session.userId, {
    title: trimmedTitle,
    artist: validatedArtist,
    audio: validatedAudio,
    cover: validatedCover,
    description: validatedDescription,
    visibility,
  });

  const user = await userStore.getById(session.userId);
  // Ring everyone you share with (PROTOCOL.md §6).
  if (user?.handle && visibility !== "private") announceNew(user);
  const handle = user?.handle ?? "";
  revalidatePath(`/${handle}`);
  revalidatePath(`/${handle}/library`);
  revalidatePath(`/${handle}/library/music`);
  revalidatePath(`/${handle}/library/music/${track.slug}`);
  revalidatePath(`/${handle}/rss.xml`);

  const redirectTo = `${tenantBase(handle)}/library/music/${track.slug}`;
  return Response.json({ track, redirectTo }, { status: 201 });
}
