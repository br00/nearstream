// POST /api/v1/export/link — a ten-minute link to download your export
// (docs/app/API.md §3c). The app opens it in the browser.

import { exportLinkToken } from "@/lib/export-link";
import { instanceUrl } from "@/lib/protocol";
import { ok, requireUser, v1 } from "@/lib/api-v1";

export const POST = v1(async (request: Request) => {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { token, expiresAt } = exportLinkToken(auth.user.id);
  return ok({ url: `${instanceUrl()}/api/export/download?token=${token}`, expiresAt });
});
