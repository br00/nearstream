// GET /api/export/download?token=… — your export as a ZIP, for the app's
// signed link (lib/export-link.ts). An expired or forged link is 404.

import { userStore } from "@/lib/user-store";
import { exportResponse } from "@/lib/export";
import { userIdFromExportToken } from "@/lib/export-link";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const userId = userIdFromExportToken(token);
  const user = userId ? await userStore.getById(userId) : null;
  if (!user) return new Response("This download link has expired. Ask for a new one in the app.", { status: 404 });
  return exportResponse(user);
}
