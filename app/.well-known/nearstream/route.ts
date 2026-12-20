// GET {instance}/.well-known/nearstream — the instance itself, not a
// person. Someone joining has no address yet, so the app finds the API
// from the instance's host (nearstream.app, or the server an invite link
// names). It carries no feed, doorbell or keys, so to the protocol
// (lib/protocol.ts `discover`) it is still "no Nearstream here": nobody
// can share with an instance. On a custom domain the proxy sends this path
// to the person's own document instead.

import { PROTOCOL_VERSION, instanceUrl } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      protocol: PROTOCOL_VERSION,
      address: new URL(instanceUrl()).host,
      name: "Nearstream",
      api: `${instanceUrl()}/api/v1`,
    },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
