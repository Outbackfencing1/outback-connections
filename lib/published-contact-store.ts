// lib/published-contact-store.ts
// The one public read, and the staff side: which listed businesses have their
// own website on file, what the check found, and which numbers are showing.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/db-errors";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { contactFromRawPayloads } from "@/lib/private-contact";
import { couldBeTheirOwnSite, plainPhone, showPhone } from "@/lib/published-contact";

export type PublishedContact = { phone: string; page_url: string; checked_at: string };

/** A number to show on a listed business's page, or null. Null is the usual answer. */
export async function publishedContactFor(client: SupabaseClient, businessId: string | null): Promise<PublishedContact | null> {
  if (!businessId) return null;
  const { data, error } = await client
    .from("published_contacts")
    .select("phone, page_url, checked_at")
    .eq("business_id", businessId)
    .eq("shown", true)
    .maybeSingle();
  if (error && !isMissingTable(error)) console.error("[numbers] read failed:", error.message);
  return data?.phone && data.page_url ? (data as PublishedContact) : null;
}

export type CheckedRow = {
  business_id: string;
  result: "on_their_site" | "not_found" | "no_answer" | "not_their_site";
  phone: string | null;
  page_url: string | null;
  checked_at: string;
  shown: boolean;
  removed_at: string | null;
};
export type Candidate = { business_id: string; title: string; slug: string; site: string; phone: string; checked: CheckedRow | null };

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/**
 * Listed businesses nobody runs yet, with their own website and a number on
 * file. Null when the database step hasn't been run or a read failed.
 */
export async function candidates(admin: SupabaseClient): Promise<{ rows: Candidate[]; listed: number } | null> {
  const [checked, listings] = await Promise.all([
    fetchAllRows((from, to) => admin.from("published_contacts").select("business_id, result, phone, page_url, checked_at, shown, removed_at").order("business_id").range(from, to)),
    fetchAllRows((from, to) =>
      admin
        .from("listings")
        .select("id, title, slug, business_id, business:businesses(website_url, claimed_by), sources:listing_sources(raw_payload)")
        .eq("kind", "service_offering")
        .eq("status", "active")
        .eq("data_source", "scraped")
        .is("user_id", null)
        .is("canonical_listing_id", null)
        .order("id")
        .range(from, to)
    ),
  ]);
  if (checked.error || listings.error || !listings.data) {
    console.error("[numbers] list failed:", (checked.error ?? listings.error)?.message);
    return null;
  }
  const byBusiness = new Map((checked.data as CheckedRow[]).map((c) => [c.business_id, c]));
  const seen = new Set<string>();
  const rows: Candidate[] = [];
  for (const l of listings.data as unknown as {
    title: string;
    slug: string;
    business_id: string | null;
    business: { website_url: string | null; claimed_by: string | null } | { website_url: string | null; claimed_by: string | null }[] | null;
    sources: { raw_payload: unknown }[] | null;
  }[]) {
    const b = first(l.business);
    const phone = plainPhone(contactFromRawPayloads((l.sources ?? []).map((s) => s.raw_payload)).phone);
    if (!l.business_id || seen.has(l.business_id) || !b || b.claimed_by || !phone || !couldBeTheirOwnSite(b.website_url)) continue;
    seen.add(l.business_id);
    rows.push({ business_id: l.business_id, title: l.title, slug: l.slug, site: b.website_url!, phone: showPhone(phone), checked: byBusiness.get(l.business_id) ?? null });
  }
  return { rows, listed: listings.data.length };
}
