import { PageShell } from "@/app/_components/page-shell";
import { NearstreamLockup } from "@/app/_components/nearstream-mark";
import { NearstreamMarkAnimated } from "@/app/_components/site/nearstream-mark-animated";
import { findOpenInvite } from "@/lib/invites";
import { instanceUrl } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "You're invited · Nearstream",
  description: "A quieter way to share with people you actually know.",
  robots: { index: false },
};

// The page an invite link opens when the app isn't installed (or on a
// laptop). It names who invited you and shows the code to type into the
// app after installing it. A used or expired invite gets the same quiet
// "ask again" page, so the URL says nothing about who joined.

type Props = { params: Promise<{ code: string }> };

const label = "font-mono text-[11px] tracking-[0.25em] uppercase text-muted-soft";

export default async function InvitePage({ params }: Props) {
  const { code } = await params;
  const open = await findOpenInvite(decodeURIComponent(code));
  const server = new URL(instanceUrl()).host;

  return (
    <PageShell leftNav={<NearstreamLockup size={24} className="text-foreground" />}>
      <main className="flex flex-1 px-6">
        <div className="mx-auto w-full max-w-lg pt-20 pb-32">
          <div className="mb-12">
            <NearstreamMarkAnimated size={120} />
          </div>
          {open ? (
            <>
              <p className={label}>An invite</p>
              <h1 className="mt-8 text-2xl font-normal tracking-tight text-foreground leading-snug">
                {`${open.inviter.displayName || open.inviter.handle} invited you to Nearstream.`}
              </h1>
              <p className="mt-6 text-sm leading-relaxed text-muted max-w-sm">
                A quieter way to share with people you actually know. No algorithm. No
                public. This invite works once, until{" "}
                {new Date(open.row.expiresAt).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "long",
                })}
                .
              </p>
              <a
                href={`nearstream://invite?server=${encodeURIComponent(server)}&code=${open.row.code}`}
                className="mt-10 inline-block border border-foreground px-5 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-foreground transition-colors hover:bg-foreground hover:text-background"
              >
                Open in the app
              </a>
              <section className="mt-16 pt-10 border-t border-border">
                <p className={label}>Your invite code</p>
                <p className="mt-4 font-mono text-2xl tracking-[0.1em] text-foreground">
                  {`${open.row.code.slice(0, 4)} ${open.row.code.slice(4)}`}
                </p>
                <p className="mt-4 text-sm leading-relaxed text-muted max-w-sm">
                  Install the Nearstream app, tap I have an invite, and enter this code. Or
                  come back to this page and tap Open in the app.
                </p>
              </section>
            </>
          ) : (
            <>
              <p className={label}>An invite</p>
              <h1 className="mt-8 text-2xl font-normal tracking-tight text-foreground leading-snug">
                This invite isn&rsquo;t valid any more.
              </h1>
              <p className="mt-6 text-sm leading-relaxed text-muted max-w-sm">
                Invites work once and last 14 days. Ask the friend who sent it for a new one.
              </p>
            </>
          )}
        </div>
      </main>
    </PageShell>
  );
}
