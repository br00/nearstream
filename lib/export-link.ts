// A short-lived link to download your export without a web session, for the
// app: it asks for a link with its bearer token (POST /api/v1/export/link)
// and hands it to the phone's browser, which downloads the ZIP from
// GET /api/export/download. The link names the user and an expiry, signed
// with AUTH_SECRET, so it can't be forged or reused after ten minutes.

import { createHmac, timingSafeEqual } from "node:crypto";

const LIFETIME_MS = 10 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`export-link:${payload}`).digest("base64url");
}

export function exportLinkToken(userId: string, now = Date.now()): { token: string; expiresAt: string } {
  const expiresAt = now + LIFETIME_MS;
  const payload = `${userId}.${expiresAt}`;
  return {
    token: `${Buffer.from(payload).toString("base64url")}.${sign(payload)}`,
    expiresAt: new Date(expiresAt).toISOString(),
  };
}

/** The user id the token was made for, or null when it's forged, malformed or expired. */
export function userIdFromExportToken(token: string, now = Date.now()): string | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const payload = Buffer.from(encoded, "base64url").toString();
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const dot = payload.lastIndexOf(".");
  const expiresAt = Number(payload.slice(dot + 1));
  if (dot <= 0 || !Number.isFinite(expiresAt) || expiresAt < now) return null;
  return payload.slice(0, dot);
}
