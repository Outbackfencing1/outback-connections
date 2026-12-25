import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ListingCard from "@/components/browse/ListingCard";
import Pagination from "@/components/browse/Pagination";
import FilterBar from "@/components/browse/FilterBar";
import JsonLd from "@/components/seo/JsonLd";
import { logSearch } from "@/lib/analytics";
import {
  breadcrumbJsonLd,
  browseRobots,
  hasFilterParams,
  humanCategory,
  itemListJsonLd,
  socialMeta,
} from "@/lib/seo";
import { getRegionBySlug, regionCounts, regionsForPostcodes, regionSlug } from "@/lib/regions";
import { liveListingCount } from "@/lib/live-counts";
import { checkPostcodeInput, postcodeFilterValue } from "@/lib/postcode-input";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { filterRuralRecords } from "@/lib/rural-postcodes";
import FencingBrowse, { homeArea, type FencingArea } from "@/components/browse/FencingBrowse";
import { FENCING_CATEGORY } from "@/lib/fencers";
import { HOME_TOWN, knownPostcode, townFor } from "@/lib/postcode-coords";
import { postWorkHref } from "@/lib/job-form";
import { workForCategory } from "@/lib/work-types";
import { deduplicateDirectoryListings } from "@/lib/directory-records";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";

type SearchParams = Record<string, string | string[] | undefined>;

function getStr(p: SearchParams, key: string): string {
  const v = p[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ "category-slug": string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [resolvedParams, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const slug = resolvedParams["category-slug"];
  const { data: cat } = await createClient()
    .from("categories")
    .select("id, label")
    .eq("slug", slug)
    .eq("pillar", "services")
    .maybeSingle();
  // Unknown slug: the page 404s, so no title built from the slug and no
  // self-canonical.
  if (!cat) {
    return { title: "Not found — Outback Connections", robots: { index: false, follow: true } };
  }
  const human = humanCategory(cat.label);
  const liveCount = await liveListingCount({
    kinds: ["service_offering", "service_request"],
    categoryId: cat.id,
  });
  const title = `${human} — Outback Connections`;
  const description = `${human} across rural Australia. Free directory, no lead fees: browse by region or postcode and ask for a quote without an account.`;
  return {
    title,
    description,
    alternates: { canonical: `/services/${slug}` },
    robots: browseRobots({ liveCount, filtered: hasFilterParams(resolvedSearchParams) }),
    ...socialMeta({ title, description, path: `/services/${slug}` }),
  };
}

/** The postcode of a small place, from the listings based there. */
async function listedVillage(
  supabase: ReturnType<typeof createClient>,
  categoryId: number | string,
  typed: string
): Promise<{ name: string; postcode: string } | null> {
  if (!/^[a-z][a-z\s'-]{2,}$/i.test(typed)) return null;
  const { data } = await supabase
    .from("listings")
    .select("postcode, business:businesses!inner(suburb)")
    .eq("category_id", categoryId)
    .eq("status", "active")
    .is("canonical_listing_id", null)
    .gt("expires_at", new Date().toISOString())
    .ilike("business.suburb", typed)
    .order("id")
    .limit(1);
  const row = data?.[0];
  const business = Array.isArray(row?.business) ? row.business[0] : row?.business;
  return row && business?.suburb ? { name: business.suburb, postcode: row.postcode } : null;
}

export default async function ServiceCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ "category-slug": string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [resolvedParams, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const supabase = createClient();
  const categorySlug = resolvedParams["category-slug"];

  // Resolve category
  const { data: cat } = await supabase
    .from("categories")
    .select("id, slug, label, pillar, active")
    .eq("slug", categorySlug)
    .maybeSingle();

  if (!cat || cat.pillar !== "services" || !cat.active) {
    notFound();
  }

  const postcodeRaw = getStr(resolvedSearchParams, "postcode").trim();
  const postcodeInput = checkPostcodeInput(postcodeRaw);
  const postcode = postcodeFilterValue(postcodeInput);
  const direction = getStr(resolvedSearchParams, "direction").trim();
  const page = Math.max(1, parseInt(getStr(resolvedSearchParams, "page") || "1", 10) || 1);

  // Fencing has its own page: confirmed fencers first, closest first.
  if (cat.slug === FENCING_CATEGORY && direction !== "requesting") {
    const people = humanCategory(cat.label);
    let area: FencingArea = homeArea;
    let heading = `${people} near ${HOME_TOWN}`;
    let notice: string | null = null;
    // A village we don't know by name may still be where somebody listed is based.
    const village = postcodeInput.kind === "invalid" ? await listedVillage(supabase, cat.id, postcodeRaw) : null;
    if (postcodeInput.kind === "invalid" && !village) {
      notice = `Postcodes are numbers, like 2800, or type a town, like Orange. Showing fencers near ${HOME_TOWN} instead.`;
    } else if (postcodeInput.kind === "prefix") {
      area = { kind: "prefix", value: postcodeInput.value };
      heading = `${people} in postcodes starting ${postcodeInput.value}`;
    } else if (postcodeInput.kind !== "none") {
      const typed = village?.postcode ?? postcode;
      const town = village?.name ?? (postcodeInput.kind === "town" ? postcodeInput.townLabel : townFor(typed));
      heading = `${people} near ${[town, typed].filter(Boolean).join(" ")}`;
      if (knownPostcode(typed)) {
        area = { kind: "near", postcode: typed, typed: true };
      } else {
        // We have no map position for it, so show its whole region.
        const reg = (await regionsForPostcodes([typed])).get(typed);
        const region = reg ? await getRegionBySlug(regionSlug(reg.region_name, reg.state)) : null;
        area = region
          ? { kind: "region", name: region.region_name, state: region.state, postcodes: region.postcodes }
          : { kind: "prefix", value: typed };
        if (!region) notice = `We couldn't match ${typed} to a region. Check the postcode, or pick an area below.`;
      }
    }
    return (
      <FencingBrowse cat={cat} area={area} heading={heading} postcodeRaw={postcodeRaw} notice={notice} page={page} />
    );
  }

  const nowIso = new Date().toISOString();
  const matchesPage = (first: number, last: number) => {
    let query = supabase
    .from("listings")
    .select(
      `
      id, anonymised_id, slug, kind, title, description, postcode, state, created_at,
      user_id, business_id, data_source, source_platform, source_url,
      category:categories(slug, label),
      business:businesses(claim_status, claimed_by, contact_phone, contact_email, website_url, suburb),
      service_details!inner(direction, rate_type, rate_amount, travel_willingness)
    `
    )
    .in("kind", ["service_offering", "service_request"])
    .eq("category_id", cat.id)
    .eq("status", "active")
    .is("canonical_listing_id", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .order("id");

    if (postcode) query = query.like("postcode", `${postcode}%`);
    if (direction) query = query.eq("service_details.direction", direction);
    return query.range(first, last);
  };

  const [{ data: rawListings }, { data: allCategoryRows }] = await Promise.all([
    fetchAllRows(matchesPage),
    fetchAllRows((first, last) => supabase
      .from("listings")
      .select(
        `
        id, anonymised_id, slug, kind, title, description, postcode, state, created_at,
        user_id, business_id, data_source, source_platform, source_url,
        category:categories(slug, label),
        business:businesses(claim_status, claimed_by, contact_phone, contact_email, website_url, suburb),
        service_details(direction)
      `
      )
      .in("kind", ["service_offering", "service_request"])
      .eq("category_id", cat.id)
      .eq("status", "active")
      .is("canonical_listing_id", null)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false })
      .order("id")
      .range(first, last)),
  ]);

  const uniqueAllCategory = deduplicateDirectoryListings(
    filterRuralRecords(allCategoryRows ?? [])
  ).uniqueListings;

  // If the user typed a small rural village/suburb name not in the static town list
  // (e.g. "Stuart Town"), match against listed suburb names before treating as invalid.
  const suburbQueryLower =
    postcodeInput.kind === "invalid" && /^[a-z][a-z\s'-]{2,}$/i.test(postcodeRaw)
      ? postcodeRaw.toLowerCase()
      : null;
  const suburbMatchedRows = suburbQueryLower
    ? uniqueAllCategory.filter((r) => {
        const details = Array.isArray(r.service_details) ? r.service_details[0] : r.service_details;
        if (direction && details?.direction !== direction) return false;
        const biz = Array.isArray(r.business) ? r.business[0] : r.business;
        const sub = (biz?.suburb ?? "").toLowerCase();
        return sub === suburbQueryLower || sub.includes(suburbQueryLower);
      })
    : [];
  const matchedViaSuburb = suburbMatchedRows.length > 0;

  const ruralListings = matchedViaSuburb
    ? suburbMatchedRows
    : deduplicateDirectoryListings(filterRuralRecords(rawListings ?? [])).uniqueListings;
  const total = ruralListings.length;
  const from = (page - 1) * PAGE_SIZE;
  const listings = ruralListings.slice(from, from + PAGE_SIZE);

  const postcodeRegionMap = await regionsForPostcodes([
    ...uniqueAllCategory.map((r) => r.postcode),
    ...(postcodeInput.kind === "postcode" || postcodeInput.kind === "town"
      ? [postcodeInput.value]
      : []),
  ]);
  const regions = await regionCounts(uniqueAllCategory.map((r) => r.postcode));

  // A full postcode or resolved town also gets "N around <region>", since
  // exact-prefix search misses neighbouring postcodes in the same area.
  let nearby: { slug: string; region_name: string; state: string; count: number } | null = null;
  let unplacedPostcode = false;
  if (postcodeInput.kind === "postcode" || postcodeInput.kind === "town") {
    const reg = postcodeRegionMap.get(postcodeInput.value);
    if (!reg) unplacedPostcode = true;
    else {
      const slug = regionSlug(reg.region_name, reg.state);
      const found = regions.find((r) => r.slug === slug);
      nearby = found
        ? { slug: found.slug, region_name: found.region_name, state: found.state, count: found.count }
        : { slug, region_name: reg.region_name, state: reg.state, count: 0 };
    }
  }

  // Automatically surface nearby contractors in the same region when an exact
  // town/postcode (like Molong 2866) only has a handful of local results.
  const exactIds = new Set(ruralListings.map((r) => r.id));
  const nearbySupplementListings =
    page === 1 && !direction && nearby && total < 6
      ? uniqueAllCategory
          .filter((r) => {
            if (exactIds.has(r.id)) return false;
            const reg = postcodeRegionMap.get(r.postcode);
            return reg ? regionSlug(reg.region_name, reg.state) === nearby.slug : false;
          })
          .slice(0, 8)
      : [];

  if (page === 1) {
    await logSearch({
      vertical: "service",
      filters: { category: categorySlug, postcode: postcode || null, direction: direction || null },
      resultCount: total,
      postcode: postcode || null,
    });
  }

  const filterQS = new URLSearchParams(
    Object.fromEntries(
      // A locality match has no postcode, so page links carry the words typed.
      Object.entries({ postcode: matchedViaSuburb ? postcodeRaw : postcode, direction }).filter(
        ([, v]) => v
      )
    )
  ).toString();

  const pageUrl = `${BASE_URL}/services/${cat.slug}`;
  const breadcrumb = breadcrumbJsonLd([
    { name: "Home", url: BASE_URL },
    { name: "Services", url: `${BASE_URL}/services` },
    { name: cat.label, url: pageUrl },
  ]);
  const itemList =
    listings.length > 0
      ? itemListJsonLd({
          name: `${humanCategory(cat.label)} — Outback Connections`,
          url: pageUrl,
          items: listings.map((l, idx) => ({
            position: from + idx + 1,
            name: l.title,
            url: `${BASE_URL}/services/listing/${l.slug}`,
          })),
        })
      : null;

  // A thin category still gets the job in front of people: the form looks wider
  // than this page and offers the jobs board.
  const jobHref = postWorkHref({ work: workForCategory(cat.slug), postcode: /^\d{4}$/.test(postcode) ? postcode : null });

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <JsonLd data={[breadcrumb, itemList]} />
      <p className="text-sm">
        <Link href="/services" className="text-neutral-600 underline">
          ← All services
        </Link>
      </p>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
          {cat.label}
        </h1>
        <Link
          href={jobHref}
          className="shrink-0 rounded-lg bg-green-700 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
        >
          Get a job done
        </Link>
      </div>

      {regions.length > 1 && (
        <nav aria-label="Browse by region" className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="self-center font-medium text-neutral-600">By region:</span>
          {regions.slice(0, 24).map((r) => (
            <Link
              key={r.slug}
              href={`/services/${cat.slug}/${r.slug}`}
              className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-neutral-800 hover:border-green-700 hover:text-green-800"
            >
              {r.region_name} <span className="text-neutral-500">({r.count})</span>
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-6">
        <FilterBar
          action={`/services/${cat.slug}`}
          postcode={postcodeRaw}
          resetHref={`/services/${cat.slug}`}
        >
          <label className="block">
            <span className="block text-xs font-medium text-neutral-700">Type</span>
            <select
              name="direction"
              defaultValue={direction}
              className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="">Both</option>
              <option value="offering">Offering</option>
              <option value="requesting">Requesting</option>
            </select>
          </label>
        </FilterBar>
        {postcodeInput.kind === "invalid" && !matchedViaSuburb && (
          <p className="mt-3 text-sm text-amber-900">
            Postcodes are numbers, like 2800 (or enter a rural town like Orange). Showing everything in{" "}
            {cat.label} instead.
          </p>
        )}
        {postcodeInput.kind === "town" && (
          <p className="mt-3 text-sm text-green-900">
            Matched town: <strong>{postcodeInput.townLabel}, {postcodeInput.state} ({postcodeInput.value})</strong>
          </p>
        )}
        {matchedViaSuburb && (
          <p className="mt-3 text-sm text-green-900">
            Showing {total} listing{total === 1 ? "" : "s"} matching locality <strong>{postcodeRaw}</strong>.
          </p>
        )}
        {nearby && (
          <p className="mt-2 text-sm text-neutral-700">
            {total} in {postcodeInput.kind === "town" ? `${postcodeInput.townLabel} (${postcode})` : postcode}
            {nearby.count > 0 && (
              <>
                {" "}·{" "}
                <Link
                  href={`/services/${cat.slug}/${nearby.slug}`}
                  className="font-medium text-green-800 underline"
                >
                  {nearby.count} around {nearby.region_name}
                </Link>
              </>
            )}
          </p>
        )}
        {unplacedPostcode && total === 0 && (
          <p className="mt-3 text-sm text-amber-900">
            We couldn&apos;t match {postcode} to a region. Check the
            postcode, or browse by region above.
          </p>
        )}
      </div>

      <div className="mt-6">
        {!listings || listings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center">
            <p className="text-sm text-neutral-700">
              {postcode
                ? `Nothing in ${cat.label} listed specifically under ${postcodeInput.kind === "town" ? `${postcodeInput.townLabel} (${postcode})` : `postcode ${postcode}`} yet.`
                : `No active listings in ${cat.label} right now.`}
            </p>
            <p className="mt-2 text-base text-neutral-800">
              {nearbySupplementListings.length > 0
                ? `See ${nearbySupplementListings.length} nearby ${nearby?.region_name} listings directly below, or `
                : ""}
              <Link href={jobHref} className="font-semibold text-green-800 underline">
                Say what you need done
              </Link>{" "}
              and the people who can do it will see it. Do this work?{" "}
              <Link href="/post/worker" className="font-semibold text-green-800 underline">
                Add yourself
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {listings.map((l) => {
              const biz = Array.isArray(l.business) ? l.business[0] ?? null : l.business;
              return (
                <li key={l.anonymised_id}>
                  <ListingCard
                    listing={{
                      anonymised_id: l.anonymised_id,
                      slug: l.slug,
                      kind: l.kind,
                      title: l.title,
                      description: l.description,
                      postcode: l.postcode,
                      state: l.state,
                      created_at: l.created_at,
                      user_id: l.user_id,
                      category: Array.isArray(l.category) ? l.category[0] ?? null : l.category,
                      data_source: l.data_source,
                      source_platform: l.source_platform,
                      business: biz,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {nearby && nearbySupplementListings.length > 0 && (
        <section className="mt-10 border-t border-neutral-200 pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">
                Nearby around {nearby.region_name}, {nearby.state}
              </h2>
              <p className="mt-0.5 text-xs text-neutral-600">
                Listed in other towns in the same region. Ask each one whether they travel to you.
              </p>
            </div>
            <Link
              href={`/services/${cat.slug}/${nearby.slug}`}
              className="text-xs font-semibold text-green-800 underline"
            >
              See all {nearby.count} around {nearby.region_name} →
            </Link>
          </div>
          <ul className="mt-4 space-y-4">
            {nearbySupplementListings.map((l) => {
              const biz = Array.isArray(l.business) ? l.business[0] ?? null : l.business;
              return (
                <li key={l.anonymised_id}>
                  <ListingCard
                    listing={{
                      anonymised_id: l.anonymised_id,
                      slug: l.slug,
                      kind: l.kind,
                      title: l.title,
                      description: l.description,
                      postcode: l.postcode,
                      state: l.state,
                      created_at: l.created_at,
                      user_id: l.user_id,
                      category: Array.isArray(l.category) ? l.category[0] ?? null : l.category,
                      data_source: l.data_source,
                      source_platform: l.source_platform,
                      business: biz,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Pagination
        page={page}
        total={total}
        pageSize={PAGE_SIZE}
        baseHref={`/services/${cat.slug}${filterQS ? `?${filterQS}` : ""}`}
      />
    </div>
  );
}
