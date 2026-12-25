import Link from "next/link";

export const metadata = {
  alternates: { canonical: "/cookies" },
  title: "Cookies notice — Outback Connections",
  description:
    "What cookies we set, why, and how to control them.",
};

const POLICY_VERSION = "v4-2026-12-26-ad-results-draft";
const LAST_UPDATED = "26 December 2026";

export default function CookiesPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Cookies notice</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Version: <span className="font-mono">{POLICY_VERSION}</span> · Last
        updated {LAST_UPDATED} ·{" "}
        <Link href="/legal/archive" className="underline">
          previous versions
        </Link>
      </p>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">Cookies the site needs</h2>
        <p className="text-neutral-800">
          These make something you asked for work, so we don&apos;t ask first.
          Most people browsing get none of them.
        </p>
        <ul className="list-disc space-y-3 pl-6 text-neutral-800">
          <li>
            <strong>Signing in</strong> (names starting{" "}
            <span className="font-mono text-xs">sb-</span>): keep you signed in.
            Set by Supabase, which runs our accounts, and gone when your session
            ends. While you sign up,{" "}
            <span className="font-mono text-xs">oc_signup_consent</span> holds
            the boxes you ticked for up to an hour.
          </li>
          <li>
            <strong>&ldquo;That worked&rdquo; messages</strong> (
            <span className="font-mono text-xs">oc_flash</span>): shown once
            after you post something. Gone within 60 seconds.
          </li>
          <li>
            <strong>Your jobs</strong> (
            <span className="font-mono text-xs">oc_jobs</span>): set when you
            post a job, so this phone can take you back to it without an
            account. It holds the private links to your last five jobs and lasts
            a year.
          </li>
          <li>
            <strong>Your own page</strong> (
            <span className="font-mono text-xs">oc_me</span>): set when you add
            yourself or answer a job, so this phone remembers your private page
            without a password. Lasts a year.
          </li>
          <li>
            <strong>Our own team</strong> (
            <span className="font-mono text-xs">oc_internal</span>): only set on
            our staff&apos;s browsers, so their visits aren&apos;t counted.
          </li>
        </ul>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">The one we ask about</h2>
        <p className="text-neutral-800">
          If you get here by tapping one of our Google ads, we may ask if we can
          tell Google when the ad works. If you say yes, we keep the ad&apos;s
          click ID on your phone for up to 90 days (
          <span className="font-mono text-xs">oc_ad</span>). If you then post a
          job, ask for a quote or add yourself, we send Google that ID, which of
          the three it was, and when. We never send your name, number, email or
          what the job is.
        </p>
        <p className="text-neutral-800">
          If you say no, the same cookie just remembers that, so we don&apos;t
          keep asking. The site works the same either way. If your browser sends
          a &ldquo;do not track&rdquo; signal, we take that as a no.
        </p>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">What we count without cookies</h2>
        <p className="text-neutral-800">
          We keep our own log of visits: listing pages opened, searches, some
          buttons tapped, the first page you landed on, and the site or ad that
          sent you. Each entry has the time, your IP address and your browser
          type. We use it to tell people from bots, count visitors and see what
          work is being looked for. It stays with us, and it isn&apos;t passed to
          an analytics or advertising company.
        </p>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">What we don&apos;t use</h2>
        <ul className="list-disc space-y-2 pl-6 text-neutral-800">
          <li>No Google Analytics, or anything like it.</li>
          <li>
            No Facebook Pixel, no Google Ads code and no other tracking code from
            another company.
          </li>
          <li>No cookies that follow you to other sites.</li>
        </ul>
        <p className="text-neutral-800">
          If that ever changes we&apos;ll update this page first, and ask you
          before setting any cookie the site doesn&apos;t need.
        </p>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">Turning them off</h2>
        <p className="text-neutral-800">
          You can clear or block cookies in your browser&apos;s settings. That
          also undoes a yes to the ad question. With cookies blocked you can
          still browse and post a job, but you can&apos;t sign in, and your phone
          won&apos;t remember your jobs or your page. Keep the link we give you.
        </p>
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-xl font-bold">Questions</h2>
        <p className="text-neutral-800">
          Email{" "}
          <a
            href="mailto:help@outbackconnections.com.au"
            className="underline"
          >
            help@outbackconnections.com.au
          </a>
          .
        </p>
      </section>

      <hr className="my-10 border-neutral-200" />

      <p className="text-xs text-neutral-600">
        Read alongside the{" "}
        <Link href="/privacy" className="underline">
          Privacy notice
        </Link>
        .
      </p>

      <div className="mt-4">
        <Link href="/" className="text-sm underline">
          ← Back to home
        </Link>
      </div>
    </div>
  );
}
