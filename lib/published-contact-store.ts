// lib/published-contact-store.ts
// The one public read, and the staff side: which listed businesses have their
// own website on file, what the check found, and which numbers are showing.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/db-errors";
import { outreachMarks } from "@/lib/directory-checks";
import { NEVER_RENEW_STATUSES } from "@/lib/directory-renewal";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { contactFromRawPayloads } from "@/lib/private-contact";
import { couldBeTheirOwnSite, plainPhone, showPhone } from "@/lib/published-contact";
import type { SiteCheck } from "@/lib/published-contact-check";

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
export type Candidate = { business_id: string; title: string; slug: string; kind: string; site: string; phone: string; checked: CheckedRow | null };

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** Never looked at, or their website didn't answer and a day has gone by. */
export const due = (r: Candidate, now = Date.now()): boolean =>
  !r.checked || (r.checked.result === "no_answer" && !r.checked.removed_at && now - new Date(r.checked.checked_at).getTime() > 86_400_000);

/**
 * Listed businesses nobody runs yet, with their own website and a number on
 * file. Never one that asked to be left alone, tapped "Don't show me", or is
 * flagged. Null when the database step hasn't been run or a read failed.
 */
export async function candidates(admin: SupabaseClient): Promise<{ rows: Candidate[]; listed: number } | null> {
  const [marks, stopped, checked, listings] = await Promise.all([
    outreachMarks(admin),
    admin.from("fencer_private").select("listing_id").not("stopped_at", "is", null).limit(1000),
    fetchAllRows((from, to) => admin.from("published_contacts").select("business_id, result, phone, page_url, checked_at, shown, removed_at").order("business_id").range(from, to)),
    fetchAllRows((from, to) =>
      admin
        .from("listings")
        .select("id, title, slug, kind, business_id, under_review, flag_count, business:businesses(website_url, claimed_by), sources:listing_sources(raw_payload)")
        .in("kind", ["service_offering", "freight"])
        .eq("status", "active")
        .eq("data_source", "scraped")
        .is("user_id", null)
        .is("canonical_listing_id", null)
        .order("id")
        .range(from, to)
    ),
  ]);
  if (!marks || stopped.error || checked.error || listings.error || !listings.data) {
    console.error("[numbers] list failed:", (stopped.error ?? checked.error ?? listings.error)?.message ?? "do-not-contact list");
    return null;
  }
  const byBusiness = new Map((checked.data as CheckedRow[]).map((c) => [c.business_id, c]));
  const left = new Set((stopped.data ?? []).map((s) => s.listing_id as string));
  const seen = new Set<string>();
  const rows: Candidate[] = [];
  for (const l of listings.data as unknown as {
    id: string;
    under_review: boolean | null;
    flag_count: number | null;
    title: string;
    slug: string;
    kind: string;
    business_id: string | null;
    business: { website_url: string | null; claimed_by: string | null } | { website_url: string | null; claimed_by: string | null }[] | null;
    sources: { raw_payload: unknown }[] | null;
  }[]) {
    if (l.under_review || (l.flag_count ?? 0) > 0 || left.has(l.id) || NEVER_RENEW_STATUSES.includes(marks.get(l.business_id ?? "") ?? "")) continue;
    const b = first(l.business);
    const phone = plainPhone(contactFromRawPayloads((l.sources ?? []).map((s) => s.raw_payload)).phone);
    if (!l.business_id || seen.has(l.business_id) || !b || b.claimed_by || !phone || !couldBeTheirOwnSite(b.website_url)) continue;
    seen.add(l.business_id);
    rows.push({ business_id: l.business_id, title: l.title, slug: l.slug, kind: l.kind, site: b.website_url!, phone: showPhone(phone), checked: byBusiness.get(l.business_id) ?? null });
  }
  return { rows, listed: listings.data.length };
}

const AT_ONCE = 4;
/** Longest one site can take: robots.txt, the home page, three more and the pauses. */
const ONE_SITE_MS = 60_000;

/**
 * Looks at the websites nobody has looked at yet, a few different sites at a
 * time, until the time runs out. Only notes what it finds: nothing here can
 * put a number on a page.
 */
export async function checkDueSites(
  admin: SupabaseClient,
  check: (site: string, phone: string) => Promise<SiteCheck>,
  budgetMs: number
): Promise<{ looked: number; matched: number; failed: number; left: number } | null> {
  const stopStarting = Date.now() + budgetMs - ONE_SITE_MS;
  const list = await candidates(admin);
  if (!list) return null;
  const queue = list.rows.filter((r) => due(r));
  const done = { looked: 0, matched: 0, failed: 0 };
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (queue.length && Date.now() < stopStarting) {
        const r = queue.shift()!;
        const found = await check(r.site, r.phone);
        const { error } = await admin.from("published_contacts").upsert(
          {
            business_id: r.business_id,
            result: found.result,
            phone: found.result === "on_their_site" ? r.phone : null,
            page_url: found.page_url,
            checked_at: new Date().toISOString(),
          },
          { onConflict: "business_id" }
        );
        if (error) {
          done.failed++;
          console.error("[numbers] check not saved:", error.message);
        } else {
          done.looked++;
          if (found.result === "on_their_site") done.matched++;
        }
      }
    })
  );
  return { ...done, left: queue.length };
}
