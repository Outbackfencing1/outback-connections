import { unstable_cache } from "next/cache";
import { createAnonClient } from "./supabase/anon";
import { fetchAllRows } from "./fetch-all-rows";
import { isRuralPostcode } from "./rural-postcodes";
import { deduplicateDirectoryListings } from "./directory-records";
import { isEligiblePublishedJobListing } from "./work-board";

export type Pillar = "services" | "jobs" | "freight" | "sale";

export type CategoryCounts = Record<string, number>;

export type PillarStats = {
  total: number;
  categoriesUsed: number;
  byCategory: CategoryCounts;
};

export type CountsByPillar = Record<Pillar, PillarStats>;

async function fetchCountsByPillar(): Promise<CountsByPillar> {
  const supabase = createAnonClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await fetchAllRows((first, last) =>
supabase
    .from("listings")
    .select(
      "id, slug, title, description, kind, category_id, postcode, state, data_source, source_platform, source_url, user_id, business_id, contact_phone, contact_email, metadata, category:categories!inner(slug, label, pillar), business:businesses(id, claim_status, contact_phone, website_url), job_details(direction, work_type, pay_type, pay_amount, start_date, duration_text, tickets)"
    )
    .eq("status", "active")
    .is("canonical_listing_id", null)
    .gt("expires_at", nowIso)
    .order("id")
    .range(first, last)
  );

  const empty = (): PillarStats => ({ total: 0, categoriesUsed: 0, byCategory: {} });
  const out: CountsByPillar = {
    services: empty(),
    jobs: empty(),
    freight: empty(),
    sale: empty(),
  };

  if (error) {
    console.error("[category-counts] fetch failed:", error.message);
    return out;
  }

  const eligibleRows = (data ?? []).filter((row) => {
    if (!isRuralPostcode(row.postcode, row.state)) return false;
    const cat = Array.isArray(row.category) ? row.category[0] : row.category;
    const pillar = cat?.pillar as Pillar | undefined;
    if (!pillar || !(pillar in out)) return false;
    if (row.kind === "job" || pillar === "jobs") {
      return isEligiblePublishedJobListing(row);
    }
    return true;
  });

  const { uniqueListings } = deduplicateDirectoryListings(eligibleRows);

  for (const row of uniqueListings) {
    const cat = Array.isArray(row.category) ? row.category[0] : row.category;
    const pillar = cat?.pillar as Pillar | undefined;
    if (!pillar || !(pillar in out)) continue;
    const bucket = out[pillar];
    bucket.total += 1;
    if (row.category_id) {
      bucket.byCategory[row.category_id] =
        (bucket.byCategory[row.category_id] ?? 0) + 1;
    }
  }
  for (const key of Object.keys(out) as Pillar[]) {
    out[key].categoriesUsed = Object.keys(out[key].byCategory).length;
  }
  return out;
}

/**
 * Cached for 60s. One query for the whole site, sliced per pillar by callers.
 * Uses the anon client (no cookies) so the cache key isn't muddied by the
 * request-scoped session.
 */
export const getCountsByPillar = unstable_cache(
  fetchCountsByPillar,
  ["category-counts-by-pillar-v2"],
  { revalidate: 60, tags: ["category-counts"] }
);

export async function getCategoryCounts(pillar: Pillar): Promise<PillarStats> {
  const all = await getCountsByPillar();
  return all[pillar];
}
