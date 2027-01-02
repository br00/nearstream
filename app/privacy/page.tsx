import Link from "next/link";
import { PageShell } from "@/app/_components/page-shell";
import { NearstreamLockup } from "@/app/_components/nearstream-mark";

// /privacy — the policy the app stores link to. Written for this instance:
// who runs it and how to reach them come from NEARSTREAM_OPERATOR and
// NEARSTREAM_CONTACT_EMAIL, so a self-hosted instance says its own name
// rather than ours. Keep it true to the code: if a change collects
// something new or sends it somewhere new, this page changes in the same PR.

export const metadata = {
  title: "Privacy · Nearstream",
  description: "What Nearstream keeps about you, where, and how to take it back.",
};

const UPDATED = "29 December 2026";

export default function PrivacyPage() {
  const operator = process.env.NEARSTREAM_OPERATOR || "the person who runs this server";
  const contact = process.env.NEARSTREAM_CONTACT_EMAIL;
  const navLinkClasses =
    "font-mono text-[11px] uppercase tracking-[0.2em] text-muted transition-colors hover:text-foreground";

  return (
    <PageShell
      leftNav={<NearstreamLockup size={24} className="text-foreground" />}
      rightNav={
        <Link href="/" className={navLinkClasses}>
          ← Home
        </Link>
      }
    >
      <main className="flex flex-1 px-6 py-16">
        <article className="mx-auto w-full max-w-lg text-sm leading-relaxed text-muted">
          <h1 className="text-2xl font-normal leading-snug tracking-tight text-foreground">
            Privacy
          </h1>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-soft">
            Updated {UPDATED}
          </p>

          <p className="mt-8 text-base text-foreground">
            Nearstream keeps what you post so your friends can read it, and
            nothing else about you. No ads, no analytics, no tracking, nothing
            sold or shared for marketing.
          </p>
          <p className="mt-4">
            This server is run by {operator}, who is responsible for the data on
            it.
            {contact ? (
              <>
                {" "}
                Questions or requests:{" "}
                <a className="text-foreground underline underline-offset-4" href={`mailto:${contact}`}>
                  {contact}
                </a>
                .
              </>
            ) : null}{" "}
            This page covers the website and the Nearstream apps for Android
            and iPhone, which talk to the same server.
          </p>

          <Section title="What we keep">
            <Item label="Your account">
              Your email address, your handle, your name and profile mark, and
              your settings (who can see your site, whether you get the daily
              email).
            </Item>
            <Item label="What you post">
              Lines, voice notes, photos, music, essays and your Now, with the
              date and who can see each one (everyone, friends, or only you).
              Photos posted from the app have their location and camera details
              removed before upload. Photos uploaded on the website are kept as
              you upload them, including any location your camera added.
            </Item>
            <Item label="Your friends">
              The addresses of the people you share with and read, and the
              private links (keys) that let them read your friends-only posts.
              Your Reader keeps a copy of your friends&rsquo; recent posts so it
              loads quickly.
            </Item>
            <Item label="Signing in">
              For each phone or computer signed in to the app: its name (such
              as &ldquo;Pixel 8&rdquo;), when it signed in and when it was last
              used. The website uses one cookie to keep you signed in; there are
              no other cookies.
            </Item>
            <Item label="Invites">
              Invites you make, and the email of whoever used them.
            </Item>
          </Section>

          <Section title="Who sees it">
            <p>
              Public posts can be seen by anyone. Friends-only posts are sent to
              the friends you chose to share with, including friends whose
              Nearstream runs on another server; that server keeps a copy for
              their Reader. Private posts are only for you.
            </p>
            <p className="mt-4">
              To run, this server uses a few companies that process data for
              us and nothing else: Vercel (hosting; its logs include IP
              addresses), Cloudflare R2 (storage for posts and media) and
              Resend (sign-in codes and the daily email). None of them may use
              it for their own purposes.
            </p>
          </Section>

          <Section title="How long we keep it">
            <p>
              Until you delete it. Deleting a post removes it and its photos or
              audio straight away, and your friends&rsquo; Readers drop it the
              next time they check. Server logs at our host are kept for a
              short time for security and then discarded.
            </p>
          </Section>

          <Section title="Taking it back">
            <Item label="Download">
              Settings &rarr; Download all my content gives you a ZIP with
              everything you posted, every photo and recording included.
            </Item>
            <Item label="Delete your account">
              In the app: Settings &rarr; Delete account. On the website:{" "}
              <Link className="text-foreground underline underline-offset-4" href="/settings#delete">
                Settings &rarr; Delete account
              </Link>
              . This deletes your site, every post and file, your Reader,
              your invites and your email from this server, at once. Friends
              stop seeing your posts; friends on other servers drop them the
              next time they check.
            </Item>
            <Item label="Your rights">
              You can ask what we hold about you, have it corrected, or have it
              deleted
              {contact ? (
                <>
                  {" "}
                  by writing to{" "}
                  <a className="text-foreground underline underline-offset-4" href={`mailto:${contact}`}>
                    {contact}
                  </a>
                </>
              ) : null}
              . If you&rsquo;re in the UK or EU you can also complain to your
              data protection authority.
            </Item>
          </Section>

          <Section title="Children">
            <p>
              Nearstream is not meant for anyone under 16, and we don&rsquo;t
              knowingly keep data about them.
            </p>
          </Section>

          <Section title="Changes">
            <p>
              If this changes, the new version goes on this page with a new
              date. A change that keeps more about you, or sends it somewhere
              new, will be told to you before it happens.
            </p>
          </Section>
        </article>
      </main>
    </PageShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-14 border-t border-border pt-10">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.25em] text-muted-soft">{title}</h2>
      <div className="mt-6 flex flex-col gap-5">{children}</div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-foreground">{label}</h3>
      <p className="mt-1">{children}</p>
    </div>
  );
}
