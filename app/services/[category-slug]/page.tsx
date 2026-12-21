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
import { filterRuralRecords } from "@/lib/rural-postcodes";
import FencingBrowse, { homeArea, type FencingArea } from "@/components/browse/FencingBrowse";
import { FENCING_CATEGORY } from "@/lib/fencers";
import { HOME_TOWN, knownPostcode, townFor } from "@/lib/postcode-coords";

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
    if (postcodeInput.kind === "invalid") {
      notice = `Postcodes are numbers, like 2800. Showing fencers near ${HOME_TOWN} instead.`;
    } else if (postcodeInput.kind === "prefix") {
      area = { kind: "prefix", value: postcodeInput.value };
      heading = `${people} in postcodes starting ${postcodeInput.value}`;
    } else if (postcodeInput.kind === "postcode") {
      const typed = postcodeInput.value;
      heading = `${people} near ${[townFor(typed), typed].filter(Boolean).join(" ")}`;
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

  let query = supabase
    .from("listings")
    .select(
      `
      anonymised_id, slug, kind, title, description, postcode, state, created_at,
      data_source, source_platform, contact_phone, contact_email,
      category:categories(slug, label),
      business:businesses(claim_status, contact_phone, contact_email, website_url, suburb, outback_verified),
      service_details!inner(direction, rate_type, rate_amount, travel_willingness)
    `
    )
    .in("kind", ["service_offering", "service_request"])
    .eq("category_id", cat.id)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);

  if (postcode) query = query.like("postcode", `${postcode}%`);
  if (direction) query = query.eq("service_details.direction", direction);

  const [{ data: rawListings }, { data: allPostcodes }] = await Promise.all([
    query,
    supabase
      .from("listings")
      .select("postcode, state")
      .in("kind", ["service_offering", "service_request"])
      .eq("category_id", cat.id)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .limit(2000),
  ]);

  const ruralListings = filterRuralRecords(rawListings ?? []);
  const total = ruralListings.length;
  const from = (page - 1) * PAGE_SIZE;
  const listings = ruralListings.slice(from, from + PAGE_SIZE);
  const ruralPostcodes = filterRuralRecords(allPostcodes ?? []);
  const regions = await regionCounts(ruralPostcodes.map((r) => r.postcode));

  // A full postcode also gets "N around <region>", since exact-prefix search
  // misses neighbouring postcodes in the same area.
  let nearby: { slug: string; region_name: string; count: number } | null = null;
  let unplacedPostcode = false;
  if (postcodeInput.kind === "postcode") {
    const reg = (await regionsForPostcodes([postcodeInput.value])).get(postcodeInput.value);
    if (!reg) unplacedPostcode = true;
    else {
      const slug = regionSlug(reg.region_name, reg.state);
      nearby = regions.find((r) => r.slug === slug) ?? { slug, region_name: reg.region_name, count: 0 };
    }
  }

  if (page === 1) {
    await logSearch({
      vertical: "service",
      filters: { category: categorySlug, postcode: postcode || null, direction: direction || null },
      resultCount: total,
      postcode: postcode || null,
    });
  }

  const filterQS = new URLSearchParams(
    Object.fromEntries(Object.entries({ postcode, direction }).filter(([, v]) => v))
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
          href="/post"
          className="shrink-0 rounded-lg bg-green-700 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
        >
          Post in this category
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
        {postcodeInput.kind === "invalid" && (
          <p className="mt-3 text-sm text-amber-900">
            Postcodes are numbers, like 2800. Showing everything in{" "}
            {cat.label} instead.
          </p>
        )}
        {nearby && (
          <p className="mt-3 text-sm text-neutral-700">
            {total} in {postcode}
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
                ? `Nothing in ${cat.label} listed for postcode ${postcode} yet.`
                : `No active listings in ${cat.label} right now.`}
            </p>
            <p className="mt-2 text-xs text-neutral-500">
              Check back soon — or{" "}
              <Link href="/post" className="underline">
                post yours
              </Link>{" "}
              and be the first.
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
                      category: Array.isArray(l.category) ? l.category[0] ?? null : l.category,
                      data_source: l.data_source,
                      source_platform: l.source_platform,
                      contact_phone: l.contact_phone,
                      contact_email: l.contact_email,
                      business_claim_status: biz?.claim_status ?? null,
                      business: biz,
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Pagination
        page={page}
        total={total}
        pageSize={PAGE_SIZE}
        baseHref={`/services/${cat.slug}${filterQS ? `?${filterQS}` : ""}`}
      />
    </div>
  );
}
