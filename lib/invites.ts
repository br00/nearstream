// Invites: how a new person joins this instance (docs/app/API.md §2a).
// A member makes an invite; the invite's code lets one new email sign up,
// once, within 14 days. Whoever joins through an invite starts out sharing
// both ways with the person who invited them.
//
// Storage, all via lib/json-collection.ts:
//
//  - invites/{sha256(code)}                  code → inviter (lookup by code)
//  - users/{inviterId}/invites/{sha256(code)} the invite row its maker sees
//  - invite-joins/{sha256(email)}             "befriend my inviter" once the
//                                             new person has a handle
//
// Only the inviter's own row keeps the code in the clear, so they can send
// it again; the lookup index holds just its hash. `usedBy` is the email the
// invite let in.

import { normalizeEmail } from "@/lib/auth";
import { jsonCollection } from "@/lib/json-collection";
import { isCodeShaped, newCode, normalizeCode, sha256b64url } from "@/lib/app-auth";
import { userStore } from "@/lib/user-store";
import { befriend } from "@/lib/sharing";
import type { User } from "@/schemas/user";

const DELETED_ACCOUNT = "deleted-account";

export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type InviteRow = {
  code: string;
  inviterId: string;
  createdAt: string;
  expiresAt: string;
  usedBy?: string;
  usedAt?: string;
  alreadyMember?: boolean;
};

type InviteIndexRow = { inviterId: string };
type InviteJoinRow = { inviterId: string };

const index = jsonCollection<InviteIndexRow>("invite-index");
const rows = jsonCollection<InviteRow>("invites");
const joins = jsonCollection<InviteJoinRow>("invite-joins");

const indexPath = (hash: string) => `invites/${hash}`;
const rowPath = (inviterId: string, hash: string) => `users/${inviterId}/invites/${hash}`;
const joinPath = (email: string) => `invite-joins/${sha256b64url(email)}`;

export const inviteHashOf = (code: string) => sha256b64url(normalizeCode(code));

export async function createInvite(inviter: User): Promise<InviteRow> {
  const code = newCode();
  const now = Date.now();
  const row: InviteRow = {
    code,
    inviterId: inviter.id,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
  };
  const hash = inviteHashOf(code);
  await rows.put(rowPath(inviter.id, hash), row);
  await index.put(indexPath(hash), { inviterId: inviter.id });
  return row;
}

/** The inviter's invites, newest first. */
export async function listInvites(inviterId: string): Promise<InviteRow[]> {
  const all = await rows.list(`users/${inviterId}/invites/`);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type OpenInvite = { hash: string; row: InviteRow; inviter: User };

const isOpen = (row: InviteRow) => !row.usedBy && Date.parse(row.expiresAt) > Date.now();

/** An invite that can still be used, with the person who made it. Unknown,
 *  used, expired and badly shaped codes all come back null. */
export async function findOpenInvite(rawCode: string): Promise<OpenInvite | null> {
  const code = normalizeCode(rawCode);
  if (!isCodeShaped(code)) return null;
  return openInviteByHash(inviteHashOf(code));
}

async function openInviteByHash(hash: string): Promise<OpenInvite | null> {
  const entry = await index.get(indexPath(hash));
  if (!entry) return null;
  const row = await rows.get(rowPath(entry.inviterId, hash));
  if (!row || !isOpen(row)) return null;
  const inviter = await userStore.getById(row.inviterId);
  if (!inviter?.handle) return null;
  return { hash, row, inviter };
}

// One claim at a time per invite, so two people racing for the same code
// can't both get in. Per process, like the auth-code lock.
const claiming = new Set<string>();

/** Use up an invite for `email`. Someone already on this instance can use
 *  one too: they don't need it to get in, but it still makes them and the
 *  inviter friends. True when this call claimed it; false when it was
 *  already used, expired, being claimed, or is the email's own invite. */
export async function claimInvite(
  hash: string,
  email: string,
  { alreadyMember = false }: { alreadyMember?: boolean } = {},
): Promise<boolean> {
  if (claiming.has(hash)) return false;
  claiming.add(hash);
  try {
    const open = await openInviteByHash(hash);
    if (!open) return false;
    const usedBy = normalizeEmail(email);
    if (normalizeEmail(open.inviter.email) === usedBy) return false;
    await rows.put(rowPath(open.row.inviterId, hash), {
      ...open.row,
      usedBy,
      usedAt: new Date().toISOString(),
      ...(alreadyMember ? { alreadyMember: true } : {}),
    });
    await joins.put(joinPath(usedBy), { inviterId: open.row.inviterId });
    return true;
  } finally {
    claiming.delete(hash);
  }
}

/** Once someone who joined by invite has a handle, they and their inviter
 *  share with each other. Runs once; a later call finds nothing to do. */
export async function befriendInviter(user: User): Promise<void> {
  if (!user.handle) return;
  const path = joinPath(normalizeEmail(user.email));
  const join = await joins.get(path);
  if (!join) return;
  const inviter = await userStore.getById(join.inviterId);
  if (inviter?.handle) await befriend(inviter, user);
  await joins.delete(path);
}

/** Account deletion: the codes this user made stop working, and a join
 *  still waiting for them is dropped. Their own invite rows go with the
 *  final sweep of `users/{id}/`. */
export async function deleteInvitesOf(user: User): Promise<void> {
  for (const row of await listInvites(user.id)) {
    await index.delete(indexPath(inviteHashOf(row.code)));
  }
  await joins.delete(joinPath(normalizeEmail(user.email)));
}

/** Account deletion, on the inviter's side: an invite the deleted person
 *  used keeps saying it was used (an empty `usedBy` would reopen it), but
 *  no longer by their email. */
export async function forgetInvitee(inviterId: string, email: string): Promise<void> {
  const gone = normalizeEmail(email);
  for (const row of await listInvites(inviterId)) {
    if (row.usedBy !== gone) continue;
    await rows.put(rowPath(inviterId, inviteHashOf(row.code)), { ...row, usedBy: DELETED_ACCOUNT });
  }
}
