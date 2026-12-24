// lib/live-counts.ts
// How many active, unexpired listings a browse page has, for noindex
// decisions in generateMetadata. Returns null on any error so a database
// blip never noindexes a real page (see browseRobots in lib/seo.ts).
import { createAnonClient } from "./supabase/anon";
import { fetchAllRows } from "./fetch-all-rows";
import { isRuralPostcode } from "./rural-postcodes";
import { deduplicateDirectoryListings } from "./directory-records";
import { isEligiblePublishedJobListing } from "./work-board";

export async function liveListingCount(filter: {
  kinds: string[];
  categoryId?: string;
  /** Limit to these postcodes (a region page). */
  postcodes?: string[];
}): Promise<number | null> {
  try {
    const client = createAnonClient();
    const nowIso = new Date().toISOString();
    const page = (first: number, last: number) => {
      let query = client
      .from("listings")
      .select(
        "id, slug, title, description, kind, postcode, state, data_source, source_platform, source_url, user_id, business_id, contact_phone, contact_email, metadata, category:categories(slug, label, pillar), business:businesses(id, claim_status, contact_phone, website_url), job_details(direction, work_type, pay_type, pay_amount, start_date, duration_text, tickets)"
      )
      .in("kind", filter.kinds)
      .eq("status", "active")
      .is("canonical_listing_id", null)
      .gt("expires_at", nowIso)
        .order("id");
      if (filter.categoryId) query = query.eq("category_id", filter.categoryId);
      if (filter.postcodes) query = query.in("postcode", filter.postcodes);
      return query.range(first, last);
    };
    const { data, error } = await fetchAllRows(page);
    if (error || !Array.isArray(data)) return null;
    const eligible = data.filter((r) => {
      if (!isRuralPostcode(r.postcode, r.state)) return false;
      if (r.kind === "job") return isEligiblePublishedJobListing(r);
      return true;
    });
    return deduplicateDirectoryListings(eligible).distinctBusinessCount;
  } catch {
    return null;
  }
}
