import Link from "next/link";
import PostedAt from "@/components/PostedAt";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import ContactBlock from "@/components/detail/ContactBlock";
import ExpiredListingBanner from "@/components/detail/ExpiredListingBanner";
import FlagForm from "@/components/detail/FlagForm";
import LegalConcernForm from "@/components/detail/LegalConcernForm";
import OwnerActions from "@/components/detail/OwnerActions";
import EnquiryForm from "@/components/detail/EnquiryForm";
import VendorTrustSection from "@/components/detail/VendorTrustSection";
import ShareListingBar from "@/components/detail/ShareListingBar";
import JsonLd from "@/components/seo/JsonLd";
import { buildDescription, buildTitle, breadcrumbJsonLd } from "@/lib/seo";
import { logEvent } from "@/lib/analytics";
import { enquiryNoticeFrom } from "@/lib/enquiry-fallback";
import {
  CONDITION_LABELS,
  DELIVERY_LABELS,
  commodityLabel,
  estimateLotSummary,
  priceLine,
  proofBadgeLabel,
  quantityLine,
  type Condition,
  type Delivery,
} from "@/lib/sale";

export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = createClient();
  let { data } = await supabase
    .from("listings")
    .select(`title, description, postcode, status, category:categories(label)`)
    .eq("slug", slug)
    .eq("kind", "for_sale")
    .maybeSingle();

  if (!data) {
    const admin = createAdminClient();
    if (admin) {
      const fb = await admin
        .from("listings")
        .select(`title, description, postcode, status, category:categories(label)`)
        .eq("slug", slug)
        .eq("kind", "for_sale")
        .in("status", ["active", "expired", "closed"])
        .maybeSingle();
      data = fb.data as typeof data;
    }
  }

  if (!data) return { title: "Listing not found — Outback Connections" };
  const cat = Array.isArray(data.category) ? data.category[0] : data.category;
  const title = buildTitle({ listingTitle: data.title, categoryLabel: cat?.label ?? "For sale", postcode: data.postcode });
  const description = buildDescription(data.description);
  return { title, description, openGraph: { title, description, type: "article" }, twitter: { card: "summary", title, description } };
}

type SaleDetail = {
  price_cents: number | null;
  price_type: string;
  quantity: number | null;
  unit: string | null;
  condition: string;
  delivery: string;
  sold_at: string | null;
  sub_category?: string | null;
  harvest_season?: string | null;
  proof_badges?: string[] | null;
};

export default async function SaleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const enquiryNotice = enquiryNoticeFrom(await searchParams);
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const viewer = userData.user;

  const fullCols = `
      id, anonymised_id, slug, kind, side, title, description, postcode, state,
      created_at, expires_at, user_id, status, category_id, business_id,
      contact_email, contact_phone, contact_best_time,
      category:categories(slug, label),
      business:businesses(contact_phone, contact_email, website_url),
      sale_details(price_cents, price_type, quantity, unit, condition, delivery, sold_at, sub_category, harvest_season, proof_badges)
    `;

  let { data: listing, error: queryErr } = await supabase
    .from("listings")
    .select(fullCols)
    .eq("slug", slug)
    .eq("kind", "for_sale")
    .maybeSingle();

  if (queryErr) {
    const fb = await supabase
      .from("listings")
      .select(
        `
        id, anonymised_id, slug, kind, side, title, description, postcode, state,
        created_at, expires_at, user_id, status, category_id, business_id,
        contact_email, contact_phone, contact_best_time,
        category:categories(slug, label),
        business:businesses(contact_phone, contact_email, website_url),
        sale_details(price_cents, price_type, quantity, unit, condition, delivery, sold_at)
      `
      )
      .eq("slug", slug)
      .eq("kind", "for_sale")
      .maybeSingle();
    listing = fb.data as typeof listing;
  }

  if (!listing) {
    const admin = createAdminClient();
    if (admin) {
      const fb = await admin
        .from("listings")
        .select(fullCols)
        .eq("slug", slug)
        .eq("kind", "for_sale")
        .in("status", ["active", "expired", "closed"])
        .maybeSingle();
      listing = fb.data as typeof listing;
    }
  }

  if (!listing) notFound();

  const isOwner = viewer?.id === listing.user_id;
  const d = (Array.isArray(listing.sale_details)
    ? listing.sale_details[0]
    : listing.sale_details) as SaleDetail | null;
  const isExpiredOrFilled =
    listing.status === "expired" ||
    listing.status === "closed" ||
    Boolean(d?.sold_at) ||
    (listing.status === "active" && new Date(listing.expires_at) <= new Date());
  const isPubliclyVisible =
    (listing.status === "active" && new Date(listing.expires_at) > new Date()) ||
    isExpiredOrFilled;

  if (!isOwner && !isPubliclyVisible) {
    notFound();
  }

  const cat = Array.isArray(listing.category) ? listing.category[0] : listing.category;
  const pageUrl = `${BASE_URL}/sale/${listing.slug}`;
  const breadcrumb = breadcrumbJsonLd([
    { name: "Home", url: BASE_URL },
    { name: "For sale", url: `${BASE_URL}/sale` },
    { name: listing.title, url: pageUrl },
  ]);

  await logEvent({
    eventType: "listing_view",
    entityType: "listing",
    entityId: listing.id,
    vertical: "sale",
    userId: viewer?.id ?? null,
    properties: { slug: listing.slug, sub_category: d?.sub_category ?? null, expired: isExpiredOrFilled },
  });
  if (viewer && !isExpiredOrFilled && (listing.contact_email || listing.contact_phone)) {
    await logEvent({ eventType: "contact_reveal", entityType: "listing", entityId: listing.id, vertical: "sale", userId: viewer.id });
  }

  const isWanted = (listing as { side?: string | null }).side === "demand";
  const proofs = Array.isArray(d?.proof_badges) ? d.proof_badges : [];
  const lotSummary = d ? estimateLotSummary(d) : null;
  const rows: Array<{ label: string; value: string }> = [];
  if (d) {
    rows.push({ label: "Listing type", value: isWanted ? "Wanted to Buy (Chasing)" : "For Sale (Available)" });
    const sub = commodityLabel(d.sub_category);
    if (sub) rows.push({ label: "Type", value: sub });
    if (d.harvest_season) rows.push({ label: "Season / specs", value: d.harvest_season });
    rows.push({ label: isWanted ? "Target price" : "Price", value: priceLine({ price_cents: d.price_cents, price_type: d.price_type, unit: d.unit }) });
    const qty = quantityLine({ quantity: d.quantity, unit: d.unit });
    if (qty) rows.push({ label: "Quantity", value: qty });
    if (lotSummary?.totalLotText) rows.push({ label: "Estimated lot total", value: lotSummary.totalLotText });
    if (lotSummary?.truckEstimateText) rows.push({ label: "Estimated freight load", value: lotSummary.truckEstimateText });
    if (d.condition && d.condition !== "na") rows.push({ label: "Condition", value: CONDITION_LABELS[d.condition as Condition] ?? d.condition });
    if (d.delivery) rows.push({ label: "Pickup / delivery", value: DELIVERY_LABELS[d.delivery as Delivery] ?? d.delivery });
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <JsonLd data={breadcrumb} />
      <p className="text-sm">
        <Link href="/sale" className="text-neutral-600 underline">
          ← All livestock, harvest &amp; gear
        </Link>
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {isExpiredOrFilled && (
          <span className="rounded-full bg-amber-900 px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
            Archived / Expired
          </span>
        )}
        <span
          className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
            isWanted ? "bg-amber-100 text-amber-950" : "bg-green-100 text-green-900"
          }`}
        >
          {isWanted ? "Wanted to Buy" : "For Sale"}
        </span>
        {proofs.map((p) => (
          <span
            key={p}
            className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900"
          >
            ✓ {proofBadgeLabel(p)}
          </span>
        ))}
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{listing.title}</h1>
        {d && (
          <span className="shrink-0 rounded bg-green-100 px-2 py-0.5 text-base font-semibold text-green-900">
            {priceLine({ price_cents: d.price_cents, price_type: d.price_type, unit: d.unit })}
          </span>
        )}
      </div>

      <p className="mt-2 text-sm text-neutral-600">
        {commodityLabel(d?.sub_category) ?? cat?.label ?? "—"} ·{" "}
        {listing.state ? `${listing.postcode} ${listing.state}` : `Postcode ${listing.postcode}`} ·{" "}
        <PostedAt date={listing.created_at} withDate /> ·{" "}
        {isExpiredOrFilled
          ? `Expired ${new Date(listing.expires_at).toLocaleDateString("en-AU")}`
          : `Expires ${new Date(listing.expires_at).toLocaleDateString("en-AU")}`}
      </p>

      {isExpiredOrFilled && (
        <ExpiredListingBanner
          listingId={listing.id}
          kind={listing.kind}
          categoryId={listing.category_id}
          categoryName={cat?.label ?? "Livestock, Harvest & Gear"}
          postcode={listing.postcode}
          state={listing.state}
          browseHref="/sale"
        />
      )}

      {(lotSummary?.totalLotText || lotSummary?.truckEstimateText) && (
        <div className="mt-3 rounded-xl border border-green-200 bg-green-50/70 px-4 py-3 text-xs text-green-950 flex flex-wrap items-center justify-between gap-2">
          <div>
            {lotSummary.totalLotText && (
              <p className="font-bold text-sm text-green-950">
                💰 {lotSummary.totalLotText}
              </p>
            )}
            {lotSummary.truckEstimateText && (
              <p className="mt-0.5 text-green-900">
                🚛 {lotSummary.truckEstimateText}
              </p>
            )}
          </div>
          <Link
            href={`/freight?postcode=${listing.postcode}`}
            className="rounded-lg border border-green-700 bg-white px-3 py-1.5 font-semibold text-green-900 hover:bg-green-100"
          >
            Check trucks near {listing.postcode} →
          </Link>
        </div>
      )}

      {!isExpiredOrFilled && (
        <ShareListingBar
          title={listing.title}
          url={pageUrl}
          postcode={listing.postcode}
          state={listing.state}
          badgeText={isWanted ? "WANTED TO BUY" : "FOR SALE"}
          summaryLine={
            d
              ? [
                  priceLine({ price_cents: d.price_cents, price_type: d.price_type, unit: d.unit }),
                  quantityLine({ quantity: d.quantity, unit: d.unit }),
                  lotSummary?.totalLotText,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : null
          }
        />
      )}

      {d?.sold_at && (
        <p className="mt-3 inline-block rounded-lg bg-neutral-100 px-3 py-1 text-sm font-medium text-neutral-700">Sold</p>
      )}

      {isOwner && (
        <div className="mt-4">
          <OwnerActions listingId={listing.id} listingTitle={listing.title} />
        </div>
      )}

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">Description</h2>
        <p className="mt-2 whitespace-pre-line text-neutral-800">{listing.description}</p>
      </section>

      {rows.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">Details</h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-neutral-600">{r.label}</dt>
                <dd className="text-neutral-900">{r.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Auto-Suggest Freight Bar */}
      <div className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-bold text-neutral-900">
            🚛 Need a livestock crate, hay drop-deck or tipper to move this load?
          </p>
          <p className="mt-0.5 text-neutral-600">
            Browse carriers with backload space near {listing.postcode} or post your freight run for direct quotes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/freight?postcode=${listing.postcode}`}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 font-semibold text-neutral-800 hover:border-green-700"
          >
            Trucks near {listing.postcode}
          </Link>
          <Link
            href="/post/freight"
            className="rounded-lg bg-green-700 px-3 py-1.5 font-semibold text-white hover:bg-green-800"
          >
            Post freight load →
          </Link>
        </div>
      </div>

      {!isExpiredOrFilled ? (
        <>
          <section className="mt-8">
            {(() => {
              const biz = Array.isArray((listing as { business?: unknown }).business)
                ? ((listing as { business: Array<{ contact_phone?: string | null; contact_email?: string | null; website_url?: string | null }> }).business[0] ?? null)
                : ((listing as { business?: { contact_phone?: string | null; contact_email?: string | null; website_url?: string | null } | null }).business ?? null);
              const resolvedEmail = viewer
                ? listing.contact_email || biz?.contact_email || null
                : biz?.contact_email ?? null;
              const resolvedPhone = viewer
                ? listing.contact_phone || biz?.contact_phone || null
                : biz?.contact_phone ?? null;
              return (
                <ContactBlock
                  signedIn={!!viewer}
                  contactEmail={resolvedEmail}
                  contactPhone={resolvedPhone}
                  contactBestTime={viewer ? listing.contact_best_time ?? null : null}
                  websiteUrl={biz?.website_url ?? null}
                  signInRedirect={`/sale/${listing.slug}`}
                />
              );
            })()}
            <p className="mt-3 text-xs text-neutral-500">
              Private sale between you and the seller. Outback Connections doesn&apos;t handle payment,
              inspect goods, or take a commission. Inspect before you pay.
            </p>
          </section>

          {!isOwner && !d?.sold_at && (
            <section className="mt-6">
              <EnquiryForm
                listingId={listing.id}
                businessName={listing.title}
                claimed={true}
                returnTo={`/sale/${listing.slug}`}
                notice={enquiryNotice}
                heading={
                  isWanted
                    ? `Got what this buyer is chasing? Message them`
                    : `Enquire or make an offer on ${listing.title}`
                }
                ctaLabel={isWanted ? "Message buyer" : "Message seller"}
                promptLabel={
                  isWanted
                    ? "What stock, hay, grain or gear do you have available?"
                    : "Quantity, inspection time, or offer details"
                }
                postcodeLabel="Your postcode"
                placeholder={
                  isWanted
                    ? "e.g. Have 2 decks of shedded 2026 lucerne hay near Molong, can load B-double this week."
                    : "e.g. Interested in 40 bales / 1 deck, can inspect Thursday morning and arrange our own flat top."
                }
              />
            </section>
          )}
        </>
      ) : (
        <section className="mt-6 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-xl bg-neutral-300 px-4 py-2.5 text-sm font-semibold text-neutral-600"
          >
            Contact Disabled — Listing Expired or Sold
          </button>
        </section>
      )}

      <VendorTrustSection
        userId={listing.user_id}
        listingId={listing.id}
        fallbackTitle={listing.title}
        returnPath={`/sale/${listing.slug}`}
        defaultDealType={isWanted ? "sold_item" : "bought_item"}
        viewerId={viewer?.id ?? null}
      />

      {!isOwner && (
        <div className="mt-8 space-y-3">
          <FlagForm listingId={listing.id} signedIn={!!viewer} signInRedirect={`/sale/${listing.slug}`} />
          <LegalConcernForm listingId={listing.id} />
        </div>
      )}
    </div>
  );
}
