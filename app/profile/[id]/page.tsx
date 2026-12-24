import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ListingCard from "@/components/browse/ListingCard";
import IsThisYou from "@/components/detail/IsThisYou";
import VendorTrustSection from "@/components/detail/VendorTrustSection";
import ShareListingBar from "@/components/detail/ShareListingBar";
import JsonLd from "@/components/seo/JsonLd";
import { confirmedFor } from "@/lib/fencer-store";
import { plainDate } from "@/lib/fencers";
import { breadcrumbJsonLd, localBusinessJsonLd } from "@/lib/seo";
import { publicBusinessContact, type VendorTrustSummary } from "@/lib/trust";
import { isEligiblePublishedJobListing } from "@/lib/work-board";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return { title: "Profile not found — Outback Connections" };
  }
  const supabase = createClient();
  const { data: userRes } = await supabase.rpc("get_vendor_trust_summary", {
    p_user_id: id,
    p_business_id: null,
    p_listing_id: null,
  });
  let summary = userRes as VendorTrustSummary | null;
  if (!summary?.display_name && !summary?.trading_name) {
    const { data: bizRes } = await supabase.rpc("get_vendor_trust_summary", {
      p_user_id: null,
      p_business_id: id,
      p_listing_id: null,
    });
    summary = bizRes as VendorTrustSummary | null;
  }
  let name =
    summary?.trading_name || summary?.display_name || summary?.abn_entity_name || null;
  if (!name) {
    const { data: biz } = await supabase
      .from("businesses")
      .select("trading_name, legal_name")
      .eq("id", id)
      .maybeSingle();
    name = biz?.trading_name || biz?.legal_name || "Rural Member Profile";
  }

  return {
    title: `${name} — Profile & Reviews — Outback Connections`,
    description: `Active listings, reviews and what has and hasn't been checked for ${name} on Outback Connections.`,
  };
}

export default async function PublicVendorProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  const viewer = auth.user;

  // Determine whether `id` is a user_id or business_id
  const { data: bizRow } = await supabase
    .from("businesses")
    .select(
      "id, trading_name, legal_name, claim_status, claimed_by, contact_phone, contact_email, website_url, suburb, postcode, state_code"
    )
    .eq("id", id)
    .maybeSingle();

  const isBusinessId = !!bizRow;
  const resolvedUserId = isBusinessId ? bizRow.claimed_by ?? null : id;
  const resolvedBusinessId = isBusinessId ? bizRow.id : null;

  // Fetch active listings for this user or business
  let listingsQuery = supabase
    .from("listings")
    .select(
      `
      id, anonymised_id, slug, kind, side, title, description, postcode, state, created_at,
      user_id, data_source, source_platform, source_url, metadata,
      category:categories(slug, label, pillar),
      business:businesses(claim_status, claimed_by, contact_phone, contact_email, website_url, suburb),
      job_details(direction, work_type, pay_type, pay_amount, start_date, duration_text, accommodation_provided, tickets, travel_willingness, experience_years)
    `
    )
    .eq("status", "active")
    .is("canonical_listing_id", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(30);

  if (resolvedUserId && resolvedBusinessId) {
    listingsQuery = listingsQuery.or(
      `user_id.eq.${resolvedUserId},business_id.eq.${resolvedBusinessId}`
    );
  } else if (resolvedBusinessId) {
    listingsQuery = listingsQuery.eq("business_id", resolvedBusinessId);
  } else if (resolvedUserId) {
    listingsQuery = listingsQuery.eq("user_id", resolvedUserId);
  }

  const { data: rawListings } = await listingsQuery;
  // A scraped employer record with no confirmed vacancy isn't a job ad, so it
  // doesn't appear among this profile's listings.
  const listings = (rawListings ?? [])
    .filter((r) => (r.kind === "job" ? isEligiblePublishedJobListing(r) : true))
    .map((r) => {
      const cat = Array.isArray(r.category) ? r.category[0] ?? null : r.category;
      const biz = Array.isArray(r.business) ? r.business[0] ?? null : r.business;
      const jd = Array.isArray(r.job_details) ? r.job_details[0] ?? null : r.job_details;
      return {
        anonymised_id: r.anonymised_id,
        slug: r.slug,
        kind: r.kind,
        title: r.title,
        description: r.description,
        postcode: r.postcode,
        state: r.state ?? null,
        created_at: r.created_at,
        user_id: r.user_id,
        category: cat ? { slug: cat.slug, label: cat.label } : null,
        data_source: r.data_source,
        source_platform: r.source_platform,
        business: biz,
        job_meta: jd
          ? {
              ...jd,
              duration: jd.duration_text ?? null,
            }
          : null,
      };
    });

  const fallbackTitle =
    bizRow?.trading_name ||
    bizRow?.legal_name ||
    listings[0]?.title ||
    "Outback Connections Member";

  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
  const profilePostcode = bizRow?.postcode ?? listings[0]?.postcode ?? "2800";
  const profileState = bizRow?.state_code ?? listings[0]?.state ?? "NSW";
  const ownContact = publicBusinessContact(bizRow);
  const notTheirsYet = !!bizRow && !ownContact.ownerControlled;
  // They answered a farmer's job from their own link, or added themselves.
  const services = notTheirsYet ? (rawListings ?? []).filter((r) => r.kind === "service_offering").slice(0, 5) : [];
  const confirmed = (await Promise.all(services.map((r) => confirmedFor(supabase, r.id)))).find(Boolean) ?? null;
  const profileCategory = listings[0]?.category?.label ?? "Rural Contractor";
  const profileJsonLd = localBusinessJsonLd({
    name: fallbackTitle,
    postcode: profilePostcode,
    suburb: bizRow?.suburb ?? null,
    state: profileState,
    telephone: ownContact.phone,
    category: profileCategory,
    url: `${baseUrl}/profile/${id}`,
  });
  const profileBreadcrumbs = breadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}/` },
    { name: "Profiles", url: `${baseUrl}/profiles` },
    { name: fallbackTitle, url: `${baseUrl}/profile/${id}` },
  ]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <JsonLd data={[profileJsonLd, profileBreadcrumbs]} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href="/profiles" className="font-medium text-neutral-600 underline hover:text-green-800">
          ← All profiles &amp; contractors
        </Link>
        <Link href="/dashboard/settings" className="text-xs font-semibold text-green-800 underline">
          Claim or edit your profile →
        </Link>
      </div>

      <VendorTrustSection
        userId={resolvedUserId}
        businessId={resolvedBusinessId}
        fallbackTitle={fallbackTitle}
        returnPath={`/profile/${id}`}
        viewerId={viewer?.id ?? null}
        showProfileLink={false}
        isPageHeading
        confirmedOn={confirmed?.confirmed_on ?? null}
        showClaimPrompt={false}
        fallback={
          <header className="mt-6">
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 [overflow-wrap:anywhere] sm:text-3xl">
              {fallbackTitle}
            </h1>
            {notTheirsYet && (
              <p className="mt-2 text-sm text-neutral-700">
                {confirmed
                  ? `Confirmed by the fencer, ${plainDate(confirmed.confirmed_on)}.`
                  : "Not confirmed yet. We found this business online; it wasn't posted by the owner."}
              </p>
            )}
          </header>
        }
      />

      <ShareListingBar
        title={fallbackTitle}
        path={`/profile/${id}`}
        postcode={bizRow?.postcode ?? listings[0]?.postcode ?? null}
        state={bizRow?.state_code ?? listings[0]?.state ?? null}
        badge="Rural Profile & Reviews"
      />

      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl font-bold tracking-tight text-neutral-900">
            Active listings &amp; services ({listings.length})
          </h2>
          <Link href="/post" className="text-xs font-semibold text-green-800 underline">
            Post a listing →
          </Link>
        </div>

        {listings.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-center text-sm text-neutral-600">
            No active listings right now.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {listings.map((l) => (
              <ListingCard key={l.anonymised_id} listing={l} />
            ))}
          </div>
        )}
      </section>

      {notTheirsYet && <IsThisYou title={fallbackTitle} businessId={bizRow.id} confirmed={!!confirmed} />}
    </div>
  );
}
