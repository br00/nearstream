import { PageShell } from "@/app/_components/page-shell";
import { NearstreamLockup } from "@/app/_components/nearstream-mark";
import { isCodeShaped, normalizeCode } from "@/lib/app-auth";
import { instanceUrl } from "@/lib/protocol";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Sign in · Nearstream",
  robots: { index: false },
};

// The sign-in email's button opens this page, because mail apps (Gmail
// first) drop links that aren't http(s). A tap here hands the code to the
// app. Opening the page redeems nothing: the code only works together with
// the verifier the app that asked for it is holding (docs/app/API.md §2),
// so a mail scanner following the link changes nothing.

type Props = { searchParams: Promise<{ code?: string }> };

const label = "font-mono text-[11px] tracking-[0.25em] uppercase text-muted-soft";

export default async function AppSignInPage({ searchParams }: Props) {
  const { code: raw } = await searchParams;
  const code = typeof raw === "string" ? normalizeCode(raw) : "";
  const valid = isCodeShaped(code);
  const server = new URL(instanceUrl()).host;

  return (
    <PageShell leftNav={<NearstreamLockup size={24} className="text-foreground" />}>
      <main className="flex flex-1 px-6">
        <div className="mx-auto w-full max-w-lg pt-20 pb-32">
          <p className={label}>Sign in</p>
          {valid ? (
            <>
              <h1 className="mt-8 text-2xl font-normal tracking-tight text-foreground leading-snug">
                Open the Nearstream app to finish signing in.
              </h1>
              <a
                href={`nearstream://auth?server=${encodeURIComponent(server)}&code=${code}`}
                className="mt-10 inline-block border border-foreground px-5 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-foreground transition-colors hover:bg-foreground hover:text-background"
              >
                Open the app
              </a>
              <section className="mt-16 pt-10 border-t border-border">
                <p className={label}>Your code</p>
                <p className="mt-4 font-mono text-2xl tracking-[0.1em] text-foreground">
                  {`${code.slice(0, 4)} ${code.slice(4)}`}
                </p>
                <p className="mt-4 text-sm leading-relaxed text-muted max-w-sm">
                  Or type it into the app. It expires 15 minutes after the email was sent.
                </p>
              </section>
            </>
          ) : (
            <h1 className="mt-8 text-2xl font-normal tracking-tight text-foreground leading-snug">
              This sign-in link isn&rsquo;t complete. Ask the app for a new code.
            </h1>
          )}
        </div>
      </main>
    </PageShell>
  );
}
