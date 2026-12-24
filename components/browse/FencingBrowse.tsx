// components/browse/FencingBrowse.tsx — server component.
// The fencing page and its regional pages: confirmed fencers first as big
// cards, then anyone who runs their own listing, then everyone else as a plain
// list. Works without JavaScript.
import Link from "next/link";
import ListingCard from "@/components/browse/ListingCard";
import Pagination from "@/components/browse/Pagination";
import JsonLd from "@/components/seo/JsonLd";
import {
  ConfirmedFencerCard,
  NobodyConfirmed,
  OtherFencerList,
  type OtherFencer,
} from "@/components/browse/FencerLists";
import { logSearch } from "@/lib/analytics";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { oncePerFencer } from "@/lib/fencer-duplicates";
import { confirmedCards } from "@/lib/fencer-store";
import { FENCING_CATEGORY, orderCards, sydneyDate } from "@/lib/fencers";
import { ADD_FENCER_PATH, postFencingJobHref } from "@/lib/job-form";
import { HOME_POSTCODE, HOME_TOWN, roadKm, townFor } from "@/lib/postcode-coords";
import { POSTCODE_REGION_OVERRIDES, regionCounts } from "@/lib/regions";
import { filterRuralRecords } from "@/lib/rural-postcodes";
import { breadcrumbJsonLd, humanCategory, itemListJsonLd } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { publicBusinessContact } from "@/lib/trust";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const PAGE_SIZE = 20;
/** "In the area": about two hours' drive. */
const AREA_KM = 150;

export type FencingArea =
  /** Sorted by distance. `typed` is false when we assume Orange. */
  | { kind: "near"; postcode: string; typed: boolean }
  | { kind: "region"; name: string; state: string; postcodes: string[]; path?: string }
  | { kind: "prefix"; value: string };

type RowBusiness = {
  claim_status: string | null;
  claimed_by: string | null;
  suburb: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  website_url: string | null;
};
type Row = {
  id: string;
  slug: string;
  kind: string;
  title: string;
  postcode: string;
  state: string | null;
  data_source: string | null;
  source_url: string | null;
  user_id: string | null;
  business_id: string | null;
  business: RowBusiness | RowBusiness[] | null;
};

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

function runByOwner(r: Row): boolean {
  return r.data_source === "manual" || r.data_source === "claimed" || publicBusinessContact(first(r.business)).ownerControlled;
}

export default async function FencingBrowse({
  cat,
  area,
  heading,
  postcodeRaw = "",
  notice = null,
  page = 1,
}: {
  cat: { id: number | string; slug: string; label: string };
  area: FencingArea;
  heading: string;
  postcodeRaw?: string;
  notice?: string | null;
  page?: number;
}) {
  const supabase = createClient();
  const today = sydneyDate();
  const basePath = `/services/${FENCING_CATEGORY}`;

  const nowIso = new Date().toISOString();
  const [{ data }, allConfirmed] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("listings")
        .select(
          `id, slug, kind, title, postcode, state, data_source, source_url, user_id, business_id,
           business:businesses(claim_status, claimed_by, suburb, contact_phone, contact_email, website_url)`
        )
        .in("kind", ["service_offering", "service_request"])
        .eq("category_id", cat.id)
        .eq("status", "active")
        .is("canonical_listing_id", null)
        .gt("expires_at", nowIso)
        .order("id")
        .range(from, to)
    ),
    confirmedCards(supabase),
  ]);
  const confirmedIds = new Set(allConfirmed.map((c) => c.listing_id));
  const rows = oncePerFencer(filterRuralRecords((data ?? []) as Row[]), confirmedIds);
  const offers = rows.filter((r) => r.kind === "service_offering");
  const farmerJobs = rows.length - offers.length;

  // Who is in the area?
  const centre = area.kind === "near" ? area.postcode : null;
  const inArea = (postcode: string): boolean => {
    if (area.kind === "region") return area.postcodes.includes(postcode);
    if (area.kind === "prefix") return postcode.startsWith(area.value);
    const km = roadKm(area.postcode, postcode);
    return km !== null && km <= AREA_KM;
  };
  const place =
    area.kind === "region"
      ? area.name
      : area.kind === "prefix"
        ? `postcode ${area.value}`
        : townFor(area.postcode) ?? area.postcode;

  const { cards } = orderCards(
    area.kind === "near" ? allConfirmed : allConfirmed.filter((c) => inArea(c.base_postcode) || inArea(c.postcode)),
    centre ?? "",
    today,
    area.kind === "near" && area.typed
  );

  const rest = offers
    .filter((r) => !confirmedIds.has(r.id) && inArea(r.postcode))
    .map((r) => ({ row: r, km: centre ? roadKm(centre, r.postcode) : null }))
    .sort(
      (a, b) =>
        (a.km ?? 0) - (b.km ?? 0) ||
        a.row.postcode.localeCompare(b.row.postcode) ||
        a.row.title.localeCompare(b.row.title, "en-AU")
    );
  const ownerRows = rest.filter((r) => runByOwner(r.row));
  const others: OtherFencer[] = rest
    .filter((r) => !runByOwner(r.row))
    .map(({ row, km }) => ({
      slug: row.slug,
      title: row.title,
      suburb: first(row.business)?.suburb ?? null,
      postcode: row.postcode,
      state: row.state,
      distance_km: km,
    }));
  const from = (page - 1) * PAGE_SIZE;
  const shown = others.slice(from, from + PAGE_SIZE);

  // Only owners' own listings get a full card, so only they are fetched.
  const ownerIds = page === 1 ? ownerRows.map((r) => r.row.id) : [];
  const { data: ownerFull } =
    ownerIds.length > 0
      ? await supabase
          .from("listings")
          .select(
            `id, anonymised_id, slug, kind, title, description, postcode, state, created_at,
             data_source, source_platform,
             category:categories(slug, label),
             business:businesses(claim_status, claimed_by, contact_phone, contact_email, website_url, suburb)`
          )
          .in("id", ownerIds)
      : { data: [] };

  const regions = await regionCounts(offers.map((r) => r.postcode));
  const total = cards.length + ownerRows.length + others.length;
  if (page === 1) {
    await logSearch({
      vertical: "service",
      filters: {
        category: cat.slug,
        postcode: area.kind === "near" && area.typed ? area.postcode : area.kind === "prefix" ? area.value : null,
        region: area.kind === "region" ? area.name : null,
      },
      resultCount: total,
      postcode: area.kind === "near" && area.typed ? area.postcode : null,
      ...(area.kind === "region" ? { regionState: area.state } : {}),
    });
  }

  const pagePath = area.kind === "region" && area.path ? area.path : basePath;
  const pageUrl = `${BASE_URL}${pagePath}`;
  const listed = [
    ...(page === 1 ? cards.filter((c) => !c.sample).map((c) => ({ title: c.title, slug: c.slug })) : []),
    ...(page === 1 ? ownerRows.map((r) => ({ title: r.row.title, slug: r.row.slug })) : []),
    ...shown.map((o) => ({ title: o.title, slug: o.slug })),
  ];
  const jsonLd = [
    breadcrumbJsonLd([
      { name: "Home", url: BASE_URL },
      { name: "Services", url: `${BASE_URL}/services` },
      { name: cat.label, url: `${BASE_URL}${basePath}` },
      ...(pagePath === basePath ? [] : [{ name: place, url: pageUrl }]),
    ]),
    listed.length > 0
      ? itemListJsonLd({
          name: `${humanCategory(cat.label)} — Outback Connections`,
          url: pageUrl,
          items: listed.map((l, i) => ({
            position: from + i + 1,
            name: l.title,
            url: `${BASE_URL}/services/listing/${l.slug}`,
          })),
        })
      : null,
  ];
  const aroundOrange =
    area.kind === "region"
      ? area.name === HOME_TOWN && area.state === "NSW"
      : area.kind === "near" && POSTCODE_REGION_OVERRIDES[area.postcode]?.region_name === HOME_TOWN;
  const pageHref = area.kind === "region" && area.path ? area.path : postcodeRaw ? `${basePath}?postcode=${encodeURIComponent(postcodeRaw)}` : basePath;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <JsonLd data={jsonLd} />
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{heading}</h1>

      <form action={basePath} method="get" className="mt-4 flex gap-2">
        <label htmlFor="fencer-postcode" className="sr-only">
          Town or postcode
        </label>
        <input
          id="fencer-postcode"
          name="postcode"
          type="text"
          maxLength={40}
          defaultValue={postcodeRaw}
          placeholder="Town or postcode"
          className="min-h-12 w-full min-w-0 flex-1 rounded-xl border border-neutral-400 bg-white px-4 text-lg"
        />
        <button
          type="submit"
          className="min-h-12 shrink-0 rounded-xl bg-neutral-900 px-5 text-base font-semibold text-white hover:bg-neutral-700"
        >
          Search
        </button>
      </form>
      {notice && <p className="mt-2 text-sm font-medium text-amber-900">{notice}</p>}
      {area.kind === "near" && !area.typed && !notice && (
        <p className="mt-2 text-sm text-neutral-700">Closest to {HOME_TOWN} first.</p>
      )}

      {page === 1 && (
        <>
          <section aria-labelledby="confirmed-fencers" className="mt-6">
            <h2 id="confirmed-fencers" className="text-xl font-bold text-neutral-900">
              Confirmed fencers
            </h2>
            <p className="mt-1 text-sm text-neutral-700">
              They&apos;ve answered a farmer here or added themselves. Finished jobs move them up.
            </p>
            <div className="mt-4 space-y-5">
              {cards.length === 0 ? (
                <NobodyConfirmed place={place} allHref={basePath} elsewhere={allConfirmed.length} />
              ) : (
                cards.map((c) => (
                  <ConfirmedFencerCard key={c.listing_id} fencer={c} distanceKm={c.distance_km} />
                ))
              )}
            </div>
          </section>

          <aside className="mt-6 rounded-2xl bg-neutral-900 p-5 text-white">
            <p className="text-lg font-bold">Know what you need?</p>
            <p className="mt-1 text-base text-neutral-200">
              Four quick answers, then text the best three. The message is written for you. Free, no sign-in.
            </p>
            <Link
              href={postFencingJobHref(area.kind === "near" && area.typed ? area.postcode : null)}
              className="mt-3 inline-flex min-h-12 items-center rounded-xl bg-white px-5 text-base font-bold text-neutral-900 hover:bg-neutral-100"
            >
              Post a fencing job
            </Link>
            {aroundOrange && (
              <p className="mt-3 text-base">
                <Link href="/guides/orange-fencing" className="font-semibold text-white underline">
                  What to check before the fencer arrives
                </Link>
              </p>
            )}
          </aside>

          {ownerFull && ownerFull.length > 0 && (
            <section aria-labelledby="owner-listed" className="mt-8">
              <h2 id="owner-listed" className="text-xl font-bold text-neutral-900">
                Listed by the owner
              </h2>
              <ul className="mt-3 space-y-4">
                {ownerFull.map((l) => (
                  <li key={l.anonymised_id}>
                    <ListingCard listing={{ ...l, category: first(l.category), business: first(l.business) }} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section aria-labelledby="other-fencers" className="mt-8">
        <h2 id="other-fencers" className="text-xl font-bold text-neutral-900">
          Other fencers in the area, not confirmed yet
        </h2>
        {shown.length > 0 ? (
          <>
            <p className="mt-1 text-sm text-neutral-700">
              Listed from public information. They didn&apos;t post here themselves.
            </p>
            <OtherFencerList rows={shown} />
            <Pagination page={page} total={others.length} pageSize={PAGE_SIZE} baseHref={pageHref} />
          </>
        ) : (
          <p className="mt-2 rounded-xl border border-dashed border-neutral-300 bg-white p-5 text-base text-neutral-700">
            Nobody else listed around {place} yet. Try a nearby postcode.
          </p>
        )}
      </section>

      {farmerJobs > 0 && (
        <p className="mt-6 text-base">
          <Link href={`${basePath}?direction=requesting`} className="font-semibold text-green-800 underline">
            {farmerJobs} fencing job{farmerJobs === 1 ? "" : "s"} posted by farmers
          </Link>
        </p>
      )}

      {regions.length > 1 && (
        <nav aria-label="Browse by region" className="mt-8">
          <h2 className="text-base font-bold text-neutral-900">Somewhere else?</h2>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            {regions.slice(0, 24).map((r) => (
              <Link
                key={r.slug}
                href={`${basePath}/${r.slug}`}
                className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-neutral-800 hover:border-green-700 hover:text-green-800"
              >
                {r.region_name} <span className="text-neutral-500">({r.count})</span>
              </Link>
            ))}
          </div>
        </nav>
      )}

      <p className="mt-8 text-sm text-neutral-700">
        Do you do fencing?{" "}
        <Link href={ADD_FENCER_PATH} className="font-semibold text-green-800 underline">
          Add yourself, free
        </Link>
        . It takes two minutes.
      </p>
    </div>
  );
}

export const homeArea: FencingArea = { kind: "near", postcode: HOME_POSTCODE, typed: false };
