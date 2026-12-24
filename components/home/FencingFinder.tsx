// components/home/FencingFinder.tsx — server component.
// Primary above-the-fold contractor search: supports town names ("Orange",
// "Molong", "Dubbo") as well as 4-digit postcodes ("2800"), plus direct links
// into active regions and other rural trades.
import Link from "next/link";
import { createAnonClient } from "@/lib/supabase/anon";
import { ADD_FENCER_PATH, postFencingJobHref } from "@/lib/job-form";
import { deduplicateDirectoryListings } from "@/lib/directory-records";
import { regionCounts } from "@/lib/regions";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { filterRuralRecords } from "@/lib/rural-postcodes";

const CATEGORY = "fencing-contractor";

const FEATURED_OTHER_TRADES: { slug: string; label: string }[] = [
  { slug: "mobile-diesel-mechanic", label: "Mobile diesel mechanics" },
  { slug: "service-earthworks", label: "Earthworks & dams" },
  { slug: "contract-cropping", label: "Contract cropping" },
  { slug: "welding-fabrication", label: "Welding & fabrication" },
  { slug: "bore-pump-water", label: "Bore, pump & water" },
  { slug: "building-shed", label: "Sheds & yards" },
];

export default async function FencingFinder() {
  const sb = createAnonClient();
  const nowIso = new Date().toISOString();

  const { data: cats } = await sb
    .from("categories")
    .select("id, slug")
    .eq("country_code", "AU")
    .eq("pillar", "services")
    .eq("active", true);

  const catBySlug = new Map((cats ?? []).map((c) => [c.slug as string, c.id as string]));
  const fencingCatId = catBySlug.get(CATEGORY);
  if (!fencingCatId) return null;

  const { data: rows } = await fetchAllRows((first, last) =>
sb
    .from("listings")
    .select(
      `
      id, slug, title, postcode, state, created_at, user_id, business_id,
      kind, data_source, source_url, contact_phone, contact_email, category_id,
      category:categories(slug),
      business:businesses(claim_status, contact_phone, contact_email, website_url)
    `
    )
    .in("kind", ["service_offering", "service_request"])
    .eq("status", "active")
    .is("canonical_listing_id", null)
    .gt("expires_at", nowIso)
    .order("id")
    .range(first, last)
  );

  const ruralRows = deduplicateDirectoryListings(filterRuralRecords(rows ?? [])).uniqueListings;
  const fencingRows = ruralRows.filter((r) => r.category_id === fencingCatId);
  const postcodes = fencingRows.map((r) => r.postcode as string);
  if (postcodes.length === 0) return null;

  const regions = (await regionCounts(postcodes)).slice(0, 8);
  const states = Array.from(new Set(regions.map((r) => r.state)));

  const otherTradesWithCounts = FEATURED_OTHER_TRADES.map((t) => {
    const cid = catBySlug.get(t.slug);
    const count = cid ? ruralRows.filter((r) => r.category_id === cid).length : 0;
    return { ...t, count };
  }).filter((t) => t.count > 0);

  return (
    <section className="mx-auto max-w-6xl px-4 pb-8 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-green-300 bg-green-50/80 p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900 sm:text-2xl">
            Need a fencing contractor?
          </h2>
          <span className="text-xs font-semibold text-green-900">
            {postcodes.length.toLocaleString("en-AU")} contractors listed
            {states.length === 1 ? ` across ${states[0]}` : " across regional Australia"}
          </span>
        </div>
        <p className="mt-1 text-sm text-neutral-700">
          Enter your town or postcode (e.g. <strong>Orange</strong>, <strong>Molong</strong>,{" "}
          <strong>Dubbo</strong> or <strong>2800</strong>), or pick a region below. Ask any
          contractor for a quote straight from their page — no account needed.
        </p>

        <form
          action={`/services/${CATEGORY}`}
          method="get"
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <label className="sr-only" htmlFor="fencing-postcode">
            Town or postcode
          </label>
          <input
            id="fencing-postcode"
            name="postcode"
            type="text"
            maxLength={40}
            placeholder="Town or postcode, e.g. Orange or 2800"
            className="w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base shadow-sm focus:border-green-700 focus:outline-none sm:max-w-md"
          />
          <button
            type="submit"
            className="rounded-xl bg-green-700 px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-green-800"
          >
            Find contractors
          </button>
        </form>

        {regions.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-neutral-700">Popular regions:</span>
            {regions.map((r) => (
              <Link
                key={r.slug}
                href={`/services/${CATEGORY}/${r.slug}`}
                className="rounded-full border border-green-700/60 bg-white px-3 py-1 font-medium text-green-950 hover:bg-green-100"
              >
                {r.region_name} <span className="text-neutral-500">({r.count})</span>
              </Link>
            ))}
            <Link
              href={`/services/${CATEGORY}`}
              className="font-semibold text-green-800 underline hover:text-green-950"
            >
              All fencing contractors →
            </Link>
          </div>
        )}

        {otherTradesWithCounts.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-green-200/80 pt-3.5 text-xs">
            <span className="font-semibold text-neutral-700">Other rural trades:</span>
            {otherTradesWithCounts.map((t) => (
              <Link
                key={t.slug}
                href={`/services/${t.slug}`}
                className="rounded-full border border-neutral-300 bg-white px-2.5 py-1 font-medium text-neutral-800 hover:border-green-700 hover:text-green-900"
              >
                {t.label} <span className="text-neutral-500">({t.count})</span>
              </Link>
            ))}
            <Link
              href="/freight"
              className="rounded-full border border-neutral-300 bg-white px-2.5 py-1 font-medium text-neutral-800 hover:border-green-700 hover:text-green-900"
            >
              Rural freight &amp; carriers
            </Link>
            <Link href="/services" className="font-semibold text-green-800 underline">
              All 24 service categories →
            </Link>
          </div>
        )}

        <p className="mt-3.5 text-xs text-neutral-600">
          Prefer contractors to come to you?{" "}
          <Link
            href={postFencingJobHref()}
            className="font-semibold text-green-800 underline"
          >
            Post the fencing job
          </Link>{" "}
          in four quick answers and text the best three. No sign-in.
        </p>
        <p className="mt-2 text-sm text-neutral-800">
          Do you build fences?{" "}
          <Link href={ADD_FENCER_PATH} className="font-semibold text-green-800 underline">
            Add yourself
          </Link>{" "}
          in two minutes.
        </p>
        <p className="mt-3 text-xs text-neutral-600">
          Free to use. Entries marked not confirmed yet were found online; our Orange team forwards
          your quote request privately to that business only.
        </p>
      </div>
    </section>
  );
}
