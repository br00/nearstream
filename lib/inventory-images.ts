// The image list an inventory item is posted with — one set of rules for the
// web form (POST /api/inventory) and the app (POST /api/v1/pictures), so the
// two can't drift. images[0] is the cover.

import type { InventoryImage } from "@/schemas/inventory";
import { isAllowedImageType } from "@/lib/media-store";

export const MAX_IMAGES = 12;

/** Validate the cover + extras as a single canonical array. Accepts the
 *  `images` field (array of image objects) or the legacy `image` field (a
 *  single object); rejects both being missing. Returns the error message
 *  on failure. */
export function validateImages(
  imagesValue: unknown,
  legacyImage?: unknown,
): InventoryImage[] | string {
  let raw: unknown[];
  if (Array.isArray(imagesValue) && imagesValue.length > 0) {
    raw = imagesValue;
  } else if (legacyImage && typeof legacyImage === "object") {
    raw = [legacyImage];
  } else {
    return "at least one image is required";
  }
  if (raw.length > MAX_IMAGES) {
    return `too many images (max ${MAX_IMAGES} per item)`;
  }
  const out: InventoryImage[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = validateImage(raw[i]);
    if (typeof r === "string") return `images[${i}]: ${r.replace(/^image\./, "")}`;
    out.push(r);
  }
  return out;
}

function isMediaKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !value.includes("/") &&
    !value.includes("..")
  );
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && value > 0 && Number.isFinite(value);
}

function validateImage(value: unknown): InventoryImage | string {
  if (!value || typeof value !== "object") return "image is required";
  const { key, contentType, sizeBytes, thumbKey, width, height } =
    value as Record<string, unknown>;

  if (!isMediaKey(key)) return "image.key is invalid";
  if (!isAllowedImageType(contentType)) {
    return "image.contentType is not allowed";
  }
  if (!isPositiveNumber(sizeBytes)) return "image.sizeBytes is invalid";

  const result: InventoryImage = { key, contentType, sizeBytes };

  if (thumbKey !== undefined && thumbKey !== null) {
    if (!isMediaKey(thumbKey)) return "image.thumbKey is invalid";
    result.thumbKey = thumbKey;
  }
  if (width !== undefined && width !== null) {
    if (!isPositiveNumber(width)) return "image.width is invalid";
    result.width = Math.round(width);
  }
  if (height !== undefined && height !== null) {
    if (!isPositiveNumber(height)) return "image.height is invalid";
    result.height = Math.round(height);
  }
  return result;
}
