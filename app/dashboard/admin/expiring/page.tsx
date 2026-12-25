// /dashboard/admin/expiring — unclaimed directory entries about to drop off the
// site, or already gone. A person opens the source, checks the business is
// still trading, and ticks it. Replaces re-adding entries one at a time.
// Reads use the signed-in staff member's own access; private phone numbers come
// from listing_sources.raw_payload and are shown to staff only (rule 2).
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listingHref } from "@/lib/format";
import { outreachMarks } from "@/lib/directory-checks";
import { contactFromRawPayload } from "@/lib/private-contact";
import { prettyPlatform } from "@/lib/source-platforms";
import { formatPhoneHref } from "@/lib/trust";
import Pagination from "@/components/browse/Pagination";
import {
  EXPIRING_VIEWS,
  MAX_PER_SAVE,
  NEVER_RENEW_STATUSES,
  RENEW_DAYS,
  expiringCutoff,
  expiryLine,
  pageWithin,
  parseExpiringView,
  type ExpiringView,
} from "@/lib/directory-renewal";
import ExpiringList, { type ExpiringItem } from "./ExpiringList";

export const metadata = {
  title: "Expiring listings — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type BusinessRef = { trading_name: string | null; suburb: string | null; website_url: string | null };
type Row = {
  id: string;
  title: string;
  slug: string;
  kind: string;
  postcode: string | null;
  state: string | null;
  source_platform: string | null;
  source_url: string | null;
  expires_at: string;
  business_id: string;
  metadata: Record<string, unknown> | null;
  businesses: BusinessRef | BusinessRef[] | null;
};

const LIST_COLUMNS =
  "id, title, slug, kind, postcode, state, source_platform, source_url, expires_at, business_id, metadata, businesses!inner(trading_name, suburb, website_url)";
const COUNT_COLUMNS = "id, businesses!inner(id)";

export default async function ExpiringListingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/signin?next=/dashboard/admin/expiring");

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!(profile?.is_admin || profile?.is_staff)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Expiring listings</h1>
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Staff and admins only</p>
        </div>
      </div>
    );
  }

  const view = parseExpiringView(typeof sp.view === "string" ? sp.view : null);
  const now = new Date();
  const nowIso = now.toISOString();
  const cutoffIso = expiringCutoff(now).toISOString();

  // Who asked not to be contacted. If this can't be read, show nothing rather
  // than a list that might include them.
  const marks = await outreachMarks(supabase);
  const neverRenew = Array.from(marks ?? [])
    .filter(([, status]) => NEVER_RENEW_STATUSES.includes(status))
    .map(([id]) => id);

  // Same rules as renewalBlocker(), so nothing listed here is refused on save.
  function inView(which: ExpiringView, columns: string, head: boolean) {
    let q = supabase
      .from("listings")
      .select(columns, { count: "exact", head })
      .eq("data_source", "scraped")
      .neq("source_platform", "adzuna")
      .is("user_id", null)
      .in("status", ["active", "expired"])
      .eq("flag_count", 0)
      .not("under_review", "is", true)
      .is("canonical_listing_id", null)
      .eq("businesses.claim_status", "unclaimed")
      .eq("businesses.status", "active");
    if (neverRenew.length > 0) q = q.not("business_id", "in", `(${neverRenew.join(",")})`);
    if (which === "unconfirmed") {
      return q.eq("metadata->>last_check_result", "not_found").lte("expires_at", cutoffIso);
    }
    const todo = q.or("metadata->>last_check_result.is.null,metadata->>last_check_result.neq.not_found");
    return which === "dropped"
      ? todo.lte("expires_at", nowIso)
      : todo.gt("expires_at", nowIso).lte("expires_at", cutoffIso);
  }

  // Counts first: asking for a page past the end is an error, not an empty list.
  const counts = await Promise.all(EXPIRING_VIEWS.map((v) => inView(v.slug, COUNT_COLUMNS, true)));
  const total = counts[EXPIRING_VIEWS.findIndex((v) => v.slug === view)]?.count ?? 0;
  const askedPage = typeof sp.page === "string" ? sp.page : "1";
  const page = pageWithin(askedPage, total);
  const from = (page - 1) * MAX_PER_SAVE;
  const list = await inView(view, LIST_COLUMNS, false)
    .order("expires_at", { ascending: view !== "dropped" })
    .order("id")
    .range(from, from + MAX_PER_SAVE - 1);
  const rows = (list.data ?? []) as unknown as Row[];

  const phoneByListing = new Map<string, string>();
  if (rows.length > 0) {
    const { data: sources } = await supabase
      .from("listing_sources")
      .select("listing_id, raw_payload")
      .in("listing_id", rows.map((r) => r.id));
    for (const s of sources ?? []) {
      const phone = contactFromRawPayload(s.raw_payload).phone;
      if (phone) phoneByListing.set(s.listing_id as string, phone);
    }
  }

  const items: ExpiringItem[] = rows.map((r) => {
    const business = Array.isArray(r.businesses) ? r.businesses[0] ?? null : r.businesses;
    const phone = marks?.has(r.business_id) ? null : phoneByListing.get(r.id) ?? null;
    const isSearch = r.metadata?.source_url_kind === "search";
    return {
      id: r.id,
      title: r.title,
      place: [business?.suburb, r.postcode, r.state].filter(Boolean).join(" "),
      foundOn: prettyPlatform(r.source_platform),
      expiryLine: expiryLine(r.expires_at, now),
      listingHref: listingHref(r.kind, r.slug),
      sourceUrl: r.source_url,
      sourceLabel: isSearch ? "Search for it" : "Open the source",
      websiteUrl: business?.website_url ?? null,
      phone,
      phoneHref: formatPhoneHref(phone),
    };
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Expiring listings</h1>
      <p className="mt-2 text-sm text-neutral-700">
        Businesses offering a service stay up until they claim their page, so they aren&apos;t listed here any more.
        This is for the rest, like carriers: open the source, make sure the business is still trading, then tick it.
        Ticked listings stay up for another {RENEW_DAYS} days.
      </p>
      <p className="mt-2 text-sm text-neutral-700">
        Only tick the ones you looked at today. If you can&apos;t tell, press
        &quot;Couldn&apos;t confirm&quot; and the listing will drop off on its own.
      </p>

      <nav aria-label="Which listings to show" className="mt-5 flex flex-wrap gap-2">
        {EXPIRING_VIEWS.map((v, i) => (
          <Link
            key={v.slug}
            href={`/dashboard/admin/expiring?view=${v.slug}`}
            aria-current={v.slug === view ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
              v.slug === view
                ? "border-green-800 bg-green-800 text-white"
                : "border-neutral-300 bg-white text-neutral-800 hover:border-green-700"
            }`}
          >
            {v.label} ({counts[i].error ? "?" : counts[i].count ?? 0})
          </Link>
        ))}
      </nav>

      {list.error || !marks ? (
        <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          Couldn&apos;t load the list, so this isn&apos;t an empty list. Refresh the page to try again.
        </p>
      ) : (
        <>
          {items.length > 0 && (
            <p className="mt-5 text-sm text-neutral-600">
              Showing {from + 1} to {from + items.length} of {list.count ?? total}.
              {total > MAX_PER_SAVE && " Save your ticks before you change page."}
            </p>
          )}
          {/* key: a new view or page starts with nothing ticked. It uses the page
              asked for, so saving the last entry on a page keeps its message. */}
          <ExpiringList key={`${view}-${askedPage}`} items={items} />
          <Pagination
            page={page}
            total={list.count ?? total}
            pageSize={MAX_PER_SAVE}
            baseHref={`/dashboard/admin/expiring?view=${view}`}
          />
        </>
      )}
    </div>
  );
}
