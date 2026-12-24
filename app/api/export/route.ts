// GET /api/export — your export as a ZIP (lib/export.ts). Auth-gated to
// the signed-in user — you can only export your own data.

import { getSession } from "@/lib/auth";
import { userStore } from "@/lib/user-store";
import { exportResponse } from "@/lib/export";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const user = await userStore.getById(session.userId);
  if (!user) {
    return Response.json({ error: "user not found" }, { status: 404 });
  }
  return exportResponse(user);
}
