import Link from "next/link";
import PostedAt from "@/components/PostedAt";
import { createClient } from "@/lib/supabase/server";
import { getCountsByPillar, type PillarStats } from "@/lib/category-counts";
import { kindLabel, listingHref } from "@/lib/format";
import FencingFinder from "@/components/home/FencingFinder";
import RuralMarketplaceHub from "@/components/home/RuralMarketplaceHub";
import { socialMeta } from "@/lib/seo";

const RECENT_MIN_TO_SHOW = 5;
const RECENT_LIMIT = 6;
const PILLAR_COUNT_MIN = 10;

const HOME_TITLE =
  "Find a fencing contractor, rural workers, livestock & hay — Outback Connections";
const HOME_DESCRIPTION =
  "Rural Australia's free one-stop marketplace & work board: find a fencing contractor, hire drivers & machine operators, list your skills, or buy and sell livestock, hay, grain and gear with no lead fees or commission.";

export const metadata = {
  alternates: { canonical: "/" },
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  ...socialMeta({ title: HOME_TITLE, description: HOME_DESCRIPTION, path: "/" }),
};

export const dynamic = "force-dynamic";

async function getLiveStats() {
  const supabase = createClient();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date().toISOString();

  const [active, recent, postcodes] = await Promise.all([
    supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .gt("expires_at", nowIso),
    supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .gte("created_at", sevenDaysAgo),
    supabase
      .from("listings")
      .select("postcode")
      .eq("status", "active")
      .gt("expires_at", nowIso),
  ]);

  const distinctPostcodes = new Set((postcodes.data ?? []).map((r) => r.postcode))
    .size;

  return {
    active: active.count ?? 0,
    recent: recent.count ?? 0,
    postcodes: distinctPostcodes,
  };
}

type RecentListing = {
  slug: string;
  kind: string;
  title: string;
  postcode: string;
  state: string | null;
  created_at: string;
  data_source: string | null;
  category: { label: string } | null;
};

function isMetroSydneyPostcode(postcode: string): boolean {
  const n = Number.parseInt(postcode, 10);
  return Number.isFinite(n) && n >= 2000 && n <= 2249;
}

async function getRecentListings(): Promise<RecentListing[]> {
  const supabase = createClient();
  const nowIso = new Date().toISOString();

  // Pull first-party / claimed listings first, then recent regional listings.
  const [priorityRes, recentRes] = await Promise.all([
    supabase
      .from("listings")
      .select(
        `slug, kind, title, postcode, state, created_at, data_source, category:categories(label)`
      )
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .in("data_source", ["first_party", "claimed"])
      .order("created_at", { ascending: false })
      .limit(RECENT_LIMIT),
    supabase
      .from("listings")
      .select(
        `slug, kind, title, postcode, state, created_at, data_source, category:categories(label)`
      )
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .gte("postcode", "2300")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const combined = [...(priorityRes.data ?? []), ...(recentRes.data ?? [])];
  const seen = new Set<string>();
  const picked: RecentListing[] = [];

  for (const row of combined) {
    if (seen.has(row.slug)) continue;
    if (row.data_source === "scraped" && isMetroSydneyPostcode(row.postcode)) continue;
    seen.add(row.slug);
    picked.push({
      slug: row.slug,
      kind: row.kind,
      title: row.title,
      postcode: row.postcode,
      state: row.state,
      created_at: row.created_at,
      data_source: row.data_source ?? null,
      category: Array.isArray(row.category) ? row.category[0] ?? null : row.category,
    });
    if (picked.length >= RECENT_LIMIT) break;
  }

  return picked;
}

export default async function HomePage() {
  const [stats, recent, pillarCounts] = await Promise.all([
    getLiveStats(),
    getRecentListings(),
    getCountsByPillar(),
  ]);
  const showStats = stats.active >= 10;
  const showRecent = stats.active >= RECENT_MIN_TO_SHOW && recent.length > 0;
  const totalActive =
    pillarCounts.services.total +
    pillarCounts.jobs.total +
    pillarCounts.freight.total +
    pillarCounts.sale.total;
  const showPillarCounts = totalActive >= PILLAR_COUNT_MIN;

  return (
    <div>
      {/* Hero — one-stop rural work board, contractor directory & marketplace. */}
      <section className="mx-auto max-w-5xl px-4 pb-8 pt-10 sm:pt-14">
        <p className="text-xs font-semibold uppercase tracking-wider text-green-800">
          Rural Australia&apos;s One-Stop Marketplace &amp; Work Board
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl md:text-5xl">
          Find workers, machine operators, contractors, livestock &amp; harvest — in one place.
        </h1>
        <p className="mt-4 max-w-3xl text-base text-neutral-700 sm:text-lg">
          Built so rural people don&apos;t have to dig through messy Facebook comments. List your
          skills &amp; licences, find truck drivers and header operators, book fencing contractors,
          or buy and sell livestock, hay, grain and gear — 100% free with zero commission.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/jobs"
            className="inline-flex items-center justify-center rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-800 focus:ring-offset-2"
          >
            Browse Work &amp; Skills Board
          </Link>
          <Link
            href="/post/job?direction=available_for_work"
            className="inline-flex items-center justify-center rounded-xl border border-green-700 bg-white px-5 py-3 text-base font-semibold text-green-800 shadow-sm hover:bg-green-50"
          >
            + List your skills &amp; tickets
          </Link>
          <Link
            href="/sale"
            className="inline-flex items-center justify-center rounded-xl border border-neutral-300 bg-white px-5 py-3 text-base font-semibold text-neutral-800 shadow-sm hover:border-green-700"
          >
            Livestock, Hay &amp; Gear
          </Link>
          <Link
            href="/services/fencing-contractor"
            className="inline-flex items-center justify-center rounded-xl border border-neutral-300 bg-white px-5 py-3 text-base font-semibold text-neutral-800 shadow-sm hover:border-green-700"
          >
            Find a fencer
          </Link>
        </div>
        <p className="mt-4 text-sm text-neutral-700">
          Or{" "}
          <Link href="/post" className="font-medium text-green-800 underline">
            post a job, livestock/crop sale, freight run or service
          </Link>{" "}
          — free account, post immediately on Day 1.
        </p>
      </section>

      {/* Interactive Two-Door Hub: Work & Skills Board + Livestock, Harvest & Gear */}
      <RuralMarketplaceHub />

      {/* The thing farmers ask for most. Renders nothing while the category is empty. */}
      <FencingFinder />

      {/* Live stats (item 12). Hidden if active count < 10 — never show
          fake numbers. */}
      {showStats && (
        <section className="mx-auto max-w-4xl px-4 pb-3">
          <p className="text-sm text-neutral-700">
            <strong>{stats.active.toLocaleString("en-AU")}</strong> active
            listing{stats.active === 1 ? "" : "s"}.{" "}
            <strong>{stats.recent.toLocaleString("en-AU")}</strong> new
            this week.{" "}
            <strong>{stats.postcodes.toLocaleString("en-AU")}</strong>{" "}
            postcode{stats.postcodes === 1 ? "" : "s"} covered.
          </p>
        </section>
      )}

      {/* Four pillars — always link to the browse boards so visitors are never bounced to /signin. */}
      <section className="mx-auto max-w-6xl px-4 pb-6 sm:px-6 lg:px-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <PillarCard
            href="/services"
            icon={<WrenchIcon />}
            heading="Contractors & specialists"
            blurb="Fencing contractors, bore pumps, mustering, shearing, earthworks & welding."
            countLine={
              showPillarCounts && pillarCounts.services.total > 0
                ? formatCountLine("services", pillarCounts.services)
                : null
            }
            cta="Browse services"
          />
          <PillarCard
            href="/jobs"
            icon={<HammerIcon />}
            heading="Work & skills board"
            blurb="Find truck drivers, header & machine operators, fencers & station hands — or list your skills."
            countLine={
              showPillarCounts && pillarCounts.jobs.total > 0
                ? formatCountLine("jobs", pillarCounts.jobs)
                : null
            }
            cta="Open work & skills board"
          />
          <PillarCard
            href="/sale"
            icon={<WheatTagIcon />}
            heading="Livestock, harvest & gear"
            blurb="Cattle, sheep, lucerne & cereal hay, grain, machinery & fencing steel. Zero commission."
            countLine={
              showPillarCounts && pillarCounts.sale.total > 0
                ? formatCountLine("sale", pillarCounts.sale)
                : null
            }
            cta="Open livestock & harvest"
          />
          <PillarCard
            href="/freight"
            icon={<TruckIcon />}
            heading="Freight & backloads"
            blurb="Livestock, hay, grain, machinery. Farmers needing loads moved; truckies with space."
            countLine={
              showPillarCounts && pillarCounts.freight.total > 0
                ? formatCountLine("freight", pillarCounts.freight)
                : null
            }
            cta="Open freight & backloads"
          />
        </div>
      </section>

      {/* What's on now — only shown if we have ≥ 5 active listings site-wide. */}
      {showRecent && (
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-bold text-neutral-900 sm:text-2xl">
              What&apos;s on now
            </h2>
            <Link
              href="/services"
              className="text-sm font-medium text-green-800 underline"
            >
              See all →
            </Link>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((l) => (
              <li key={l.slug}>
                <RecentCard listing={l} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* How it works */}
      <section className="mx-auto max-w-3xl px-4 py-8">
        <h2 className="text-xl font-bold text-neutral-900 sm:text-2xl">
          How it works
        </h2>
        <ol className="mt-4 space-y-3 text-neutral-800">
          <li className="flex gap-3">
            <span className="shrink-0 font-bold text-green-800">1.</span>
            <span>
              <strong>Post straight away.</strong> Create a free account in one minute and list your
              skills, a job, livestock, hay, grain, or freight immediately.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 font-bold text-green-800">2.</span>
            <span>
              <strong>Search by postcode, skill or crop.</strong> Filter by postcode, licence/ticket
              (MC, header, excavator, fencing) or hay/stock type — instead of scrolling endlessly through Facebook comments.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="shrink-0 font-bold text-green-800">3.</span>
            <span>
              <strong>Contact each other directly.</strong> No middleman,
              no messaging tax, no commission, no lead fees.
            </span>
          </li>
        </ol>
      </section>

      {/* What we don't do — single line, link out for the detail. */}
      <section className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-lg font-bold text-neutral-900 sm:text-xl">
          Free forever. No lead fees. No spam. No middleman. No fake reviews.
        </p>
        <p className="mt-3 text-sm text-neutral-700">
          <Link href="/faq" className="underline">
            Read the FAQ
          </Link>{" "}
          for the detail on what we do and don&apos;t do.
        </p>
      </section>

      {/* Final CTA strip — primary goal of the homepage is to get listings posted. */}
      <section className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-2xl border border-green-200 bg-green-50 p-8 text-center sm:p-10">
          <h2 className="text-2xl font-bold text-neutral-900 sm:text-3xl">
            Put your skills, job or stock on the board.
          </h2>
          <p className="mt-2 text-sm text-neutral-700 sm:text-base">
            Free forever with an account. Post immediately in 2 minutes.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href="/post/job?direction=available_for_work"
              className="inline-flex items-center justify-center rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-green-800"
            >
              List your skills
            </Link>
            <Link
              href="/post"
              className="inline-flex items-center justify-center rounded-xl border border-green-700 bg-white px-5 py-3 text-base font-semibold text-green-800 shadow-sm hover:bg-green-100"
            >
              Post a job, stock or service
            </Link>
          </div>
        </div>
      </section>

      {/* COI — tightened. */}
      <section className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-neutral-700">
          Run by{" "}
          <a
            href="https://outbackfencingsupplies.com.au/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            Outback Fencing &amp; Steel Supplies
          </a>
          . We built this because rural Australia deserves a decent
          marketplace — and we want you to know who&apos;s behind it.
        </p>
      </section>
    </div>
  );
}

function RecentCard({ listing }: { listing: RecentListing }) {
  const location = listing.state
    ? `${listing.postcode} ${listing.state}`
    : listing.postcode;
  return (
    <Link
      href={listingHref(listing.kind, listing.slug)}
      className="block h-full rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition hover:border-green-700 hover:shadow-md"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
        {kindLabel(listing.kind)}
      </p>
      <h3 className="mt-1 line-clamp-2 text-base font-semibold text-neutral-900">
        {listing.title}
      </h3>
      <p className="mt-2 text-xs text-neutral-600">
        {listing.category?.label ?? "—"} · {location}
      </p>
      <p className="mt-1 text-xs text-neutral-500">
        <PostedAt date={listing.created_at} dataSource={listing.data_source} />
      </p>
    </Link>
  );
}

function PillarCard({
  href,
  icon,
  heading,
  blurb,
  countLine,
  cta,
}: {
  href: string;
  icon: React.ReactNode;
  heading: React.ReactNode;
  blurb: string;
  countLine: string | null;
  cta: string;
}) {
  return (
    <Link
      href={href}
      className="group flex h-full flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-green-700 hover:shadow-md sm:p-6"
    >
      <div
        aria-hidden="true"
        className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-green-50 text-green-800"
      >
        {icon}
      </div>
      <h2 className="text-lg font-bold leading-tight text-neutral-900">
        {heading}
      </h2>
      {countLine ? (
        <p className="mt-2 text-sm font-medium text-green-800">{countLine}</p>
      ) : (
        <p className="mt-2 text-sm text-neutral-700">{blurb}</p>
      )}
      <p className="mt-auto pt-4 text-sm font-medium text-green-800">{cta} →</p>
    </Link>
  );
}

function formatCountLine(
  pillar: "services" | "jobs" | "freight" | "sale",
  stats: PillarStats
): string {
  const noun =
    pillar === "services"
      ? stats.total === 1
        ? "service"
        : "services"
      : pillar === "jobs"
        ? stats.total === 1
          ? "work listing"
          : "work listings"
        : pillar === "sale"
          ? stats.total === 1
            ? "item for sale"
            : "items for sale"
          : stats.total === 1
            ? "freight listing"
            : "freight listings";
  const cat = stats.categoriesUsed === 1 ? "category" : "categories";
  return `${stats.total.toLocaleString("en-AU")} ${noun} listed across ${stats.categoriesUsed} ${cat}.`;
}

function WrenchIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}

function HammerIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m15 12-8.5 8.5a2.12 2.12 0 1 1-3-3L12 9" />
      <path d="M17.64 15 22 10.64" />
      <path d="m20.91 11.7-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91" />
    </svg>
  );
}

function WheatTagIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <line x1="7" y1="7" x2="7.01" y2="7" />
    </svg>
  );
}

function TruckIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </svg>
  );
}
