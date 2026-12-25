import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { regionsForPostcodes } from "@/lib/regions";
import { createAdminClient } from "@/lib/supabase/admin";
import { listingHref } from "@/lib/format";
import ContactBlock from "@/components/detail/ContactBlock";
import ListedBusiness from "@/components/detail/ListedBusiness";
import FencerCalendar from "@/components/detail/FencerCalendar";
import IsThisYou from "@/components/detail/IsThisYou";
import ConfirmedDetails from "@/components/detail/ConfirmedDetails";
import SampleFencerPage from "@/components/detail/SampleFencerPage";
import TradeOfferCard from "@/components/detail/TradeOfferCard";
import EnquiryForm from "@/components/detail/EnquiryForm";
import ExpiredListingBanner from "@/components/detail/ExpiredListingBanner";
import FlagForm from "@/components/detail/FlagForm";
import LegalConcernForm from "@/components/detail/LegalConcernForm";
import OwnerActions from "@/components/detail/OwnerActions";
import VendorTrustSection from "@/components/detail/VendorTrustSection";
import ShareListingBar from "@/components/detail/ShareListingBar";
import JsonLd from "@/components/seo/JsonLd";
import { kindLabel, postedVerb, relativeTime } from "@/lib/format";
import {
  buildDescription,
  buildDirectoryDescription,
  buildTitle,
  formatListingDescription,
  serviceJsonLd,
  localBusinessJsonLd,
  breadcrumbJsonLd,
  socialMeta,
} from "@/lib/seo";
import { logEvent } from "@/lib/analytics";
import { publicBusinessContact } from "@/lib/trust";
import { responseLine } from "@/lib/enquiry-outcome";
import { workTablesReady } from "@/lib/fencing-job-server";
import { shownRatings } from "@/lib/job-ratings";
import { postWorkHref } from "@/lib/job-form";
import { workForCategory } from "@/lib/work-types";
import RatingList from "@/components/detail/RatingList";
import { ENQUIRY_ANCHOR, enquiryNoticeFrom } from "@/lib/enquiry-fallback";
import { confirmedFor, howToReach } from "@/lib/fencer-store";
import { sydneyDate } from "@/lib/fencers";
import { expiryText } from "@/lib/listing-expiry";
import { quietLinkClass } from "@/lib/link-classes";
import { publishedContactFor } from "@/lib/published-contact-store";
import { freeLine } from "@/lib/work-calendar";
import { calendarFor } from "@/lib/work-calendar-store";
import { isPracticeMode } from "@/lib/practice-mode";
import { sampleNamed } from "@/lib/sample-fencers";

export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (isPracticeMode() && sampleNamed(slug)) {
    return { title: "Sample fencer", robots: { index: false, follow: false } };
  }
  const supabase = createClient();
  let { data } = await supabase
    .from("listings")
    .select(
      `title, description, postcode, state, kind, status, user_id, data_source, category:categories(label), business:businesses(suburb, claim_status, claimed_by)`
    )
    .eq("slug", slug)
    .in("kind", ["service_offering", "service_request"])
    .maybeSingle();

  if (!data) {
    const admin = createAdminClient();
    if (admin) {
      const fb = await admin
        .from("listings")
        .select(
          `title, description, postcode, state, kind, status, user_id, data_source, category:categories(label), business:businesses(suburb, claim_status, claimed_by)`
        )
        .eq("slug", slug)
        .in("kind", ["service_offering", "service_request"])
        .in("status", ["active", "expired", "closed"])
        .maybeSingle();
      data = fb.data as typeof data;
    }
  }

  if (!data) {
    return {
      title: "Service listing not found — Outback Connections",
      robots: { index: false, follow: true },
    };
  }
  const cat = Array.isArray(data.category) ? data.category[0] : data.category;
  const biz = Array.isArray(data.business) ? data.business[0] : data.business;
  const title = buildTitle({
    listingTitle: data.title,
    categoryLabel: cat?.label ?? "Services",
    postcode: data.postcode,
    state: data.state,
  });
  let description: string;
  if (data.kind === "service_offering" && data.data_source !== "manual") {
    const region = (await regionsForPostcodes([data.postcode])).get(data.postcode);
    description = buildDirectoryDescription({
      businessName: data.title,
      categoryLabel: cat?.label ?? "Rural service",
      regionName: region?.region_name,
      suburb: biz?.suburb ?? null,
      state: data.state,
      postcode: data.postcode,
      unclaimed: data.data_source === "scraped" && !publicBusinessContact(biz).ownerControlled,
    });
  } else {
    description = buildDescription(data.description);
  }
  return {
    title,
    description,
    alternates: { canonical: `/services/listing/${slug}` },
    ...socialMeta({ title, description, path: `/services/listing/${slug}` }),
  };
}

export default async function ServiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  if (isPracticeMode() && sampleNamed(slug)) return <SampleFencerPage slug={slug} />;
  const resolvedSearchParams = await searchParams;
  const enquiryNotice = enquiryNoticeFrom(resolvedSearchParams);
  const openQuoteByDefault = resolvedSearchParams.quote === "1";
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const viewer = userData.user;

  const selectCols = `
      id, anonymised_id, slug, kind, title, description, postcode, state,
      created_at, expires_at, user_id, status, category_id,
      data_source, source_platform, source_url, business_id, metadata,
      contact_email, contact_phone, contact_best_time,
      category:categories(slug, label),
      business:businesses(claim_status, claimed_by, geo_lat, geo_lng, contact_phone, contact_email, website_url, suburb),
      service_details(direction, rate_type, rate_amount, travel_willingness)
    `;

  let { data: listing } = await supabase
    .from("listings")
    .select(selectCols)
    .eq("slug", slug)
    .in("kind", ["service_offering", "service_request"])
    .maybeSingle();

  if (!listing) {
    await redirectToCanonical(slug);
    const admin = createAdminClient();
    if (admin) {
      const fb = await admin
        .from("listings")
        .select(selectCols)
        .eq("slug", slug)
        .in("kind", ["service_offering", "service_request"])
        .in("status", ["active", "expired", "closed"])
        .maybeSingle();
      listing = fb.data as typeof listing;
    }
  }

  if (!listing) {
    notFound();
  }

  const { data: responseStats } =
    listing.kind === "service_offering"
      ? await supabase.rpc("business_response_stats", { p_listing_id: listing.id })
      : { data: null };

  const isOwner = viewer?.id === listing.user_id;
  const isExpiredOrFilled =
    listing.status === "expired" ||
    listing.status === "closed" ||
    (listing.status === "active" && new Date(listing.expires_at) <= new Date());
  const isPubliclyVisible =
    (listing.status === "active" && new Date(listing.expires_at) > new Date()) ||
    isExpiredOrFilled;

  if (!isOwner && !isPubliclyVisible) {
    await redirectToCanonical(slug);
    notFound();
  }
  if (!isOwner && isExpiredOrFilled) {
    // Still honour a canonical 301 redirect if this row was merged into a newer active listing
    await redirectToCanonical(slug);
  }

  const detail = Array.isArray(listing.service_details)
    ? listing.service_details[0]
    : listing.service_details;
  const cat = Array.isArray(listing.category) ? listing.category[0] : listing.category;
  const business = Array.isArray(listing.business)
    ? listing.business[0]
    : listing.business;
  const publicContact = publicBusinessContact(business);
  const isUnclaimedScraped =
    listing.data_source === "scraped" && !publicContact.ownerControlled;
  // A profile nobody runs yet stays up until it's claimed, so it has no date to show.
  const expiry =
    isUnclaimedScraped && listing.kind === "service_offering" && !isExpiredOrFilled
      ? null
      : expiryText(listing.expires_at, isExpiredOrFilled);
  const trustBadge = publicContact.ownerControlled ? "Claimed by the owner" : null;
  // They answered a job from their own link, or added themselves (AGENTS.md rule 1).
  const confirmed =
    listing.kind === "service_offering" && !isExpiredOrFilled ? await confirmedFor(supabase, listing.id) : null;
  // Someone runs this page: show when they're free, if they've said.
  const calendar = (listing.user_id || confirmed) && !isExpiredOrFilled ? await calendarFor(supabase, listing.id) : null;
  // Nobody does yet: how can a farmer reach them? A number only when it's on
  // their own website; otherwise the job form, which lets the farmer text them.
  const listedOnly = isUnclaimedScraped && listing.kind === "service_offering" && !isExpiredOrFilled;
  const number = listedOnly ? await publishedContactFor(supabase, listing.business_id) : null;
  const work = workForCategory(cat?.slug);
  // Someone who added themselves has no account, so nobody reads a form there.
  const noAccount = !!confirmed && !listing.user_id;
  const ready = (listedOnly || noAccount) && (await workTablesReady());
  const reach = ready ? await reachNow(listing.id) : null;
  const jobHref = reach ? postWorkHref({ work, for: listing.slug }) : null;
  const ratings = confirmed?.rating_count ? await shownRatings(supabase, listing.id) : [];
  const responded = responseLine(responseStats as { answered?: number; responded?: number } | null);

  // AGENTS.md rule #2 & #3: Unclaimed scraped rows never expose phone/email in
  // public HTML or JSON-LD; only owner-claimed businesses or signed-in viewers
  // on member-posted listings see direct phone/email.
  const canSeePosterContact = !!viewer && !isUnclaimedScraped;
  const resolvedPhone =
    (canSeePosterContact ? listing.contact_phone : null) || publicContact.phone;
  const resolvedEmail =
    (canSeePosterContact ? listing.contact_email : null) || publicContact.email;
  const resolvedWebsite = business?.website_url || null;
  const resolvedSuburb = business?.suburb || null;
  const phoneDigits = resolvedPhone ? resolvedPhone.replace(/[^\d+]/g, "") : null;

  const displayDescription = formatListingDescription({
    description: listing.description,
    businessName: listing.title,
    categoryName: cat?.label,
    suburb: resolvedSuburb,
    postcode: listing.postcode,
    state: listing.state,
    unclaimed: isUnclaimedScraped,
  });

  await logEvent({
    eventType: "listing_view",
    entityType: "listing",
    entityId: listing.id,
    vertical: "service",
    userId: viewer?.id ?? null,
    properties: { slug: listing.slug, expired: isExpiredOrFilled },
  });
  if (viewer && !isUnclaimedScraped && !isExpiredOrFilled && (resolvedEmail || resolvedPhone)) {
    await logEvent({
      eventType: "contact_reveal",
      entityType: "listing",
      entityId: listing.id,
      vertical: "service",
      userId: viewer.id,
    });
  }

  // Offerings -> Service + LocalBusiness / HomeAndConstructionBusiness.
  const pageUrl = `${BASE_URL}/services/listing/${listing.slug}`;
  const jsonLdBlocks: Record<string, unknown>[] = [];
  if (listing.kind === "service_offering") {
    jsonLdBlocks.push(
      serviceJsonLd({
        title: listing.title,
        description: displayDescription,
        postcode: listing.postcode,
        suburb: resolvedSuburb,
        state: listing.state,
        category: cat?.label ?? "Service",
        rateType: detail?.rate_type ?? null,
        rateAmount: detail?.rate_amount ?? null,
        baseUrl: BASE_URL,
        slug: listing.slug,
      }),
      localBusinessJsonLd({
        name: listing.title,
        postcode: listing.postcode,
        suburb: resolvedSuburb,
        state: listing.state,
        telephone: !isExpiredOrFilled ? publicContact.phone : null,
        geoLat: business?.geo_lat ?? null,
        geoLng: business?.geo_lng ?? null,
        category: cat?.label ?? null,
        categorySlug: cat?.slug ?? null,
        url: pageUrl,
      })
    );
  }
  jsonLdBlocks.push(
    breadcrumbJsonLd([
      { name: "Home", url: BASE_URL },
      { name: "Services", url: `${BASE_URL}/services` },
      ...(cat ? [{ name: cat.label, url: `${BASE_URL}/services/${cat.slug}` }] : []),
      { name: listing.title, url: pageUrl },
    ])
  );

  const isFencingCategory =
    cat?.slug === "fencing-contractor" || cat?.slug === "fencing-labour";

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <JsonLd data={jsonLdBlocks} />
      <p className="text-sm">
        <Link
          href={cat ? `/services/${cat.slug}` : "/services"}
          className="text-neutral-600 underline"
        >
          ← {cat?.label ?? "All services"}
        </Link>
      </p>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{listing.title}</h1>
        <span className="flex flex-wrap items-center gap-2">
          {isExpiredOrFilled && (
            <span className="rounded-full bg-amber-900 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
              Archived / Expired
            </span>
          )}
          {trustBadge && (
            <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-green-800">
              {trustBadge}
            </span>
          )}
          {!isUnclaimedScraped && (
            <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-neutral-700">
              {kindLabel(listing.kind)}
            </span>
          )}
        </span>
      </div>

      {!listedOnly && <p className="mt-2 text-sm text-neutral-600">
        {cat?.label ?? "—"} ·{" "}
        {resolvedSuburb ? `${resolvedSuburb}, ` : ""}
        {listing.state ? `${listing.postcode} ${listing.state}` : `Postcode ${listing.postcode}`}{" "}
        {!isUnclaimedScraped && ` · ${postedVerb(listing.data_source)} ${relativeTime(listing.created_at)}`}
        {expiry && ` · ${expiry}`}
      </p>}

      {confirmed && <ConfirmedDetails fencer={confirmed} quoteHref={jobHref ?? undefined} />}
      <FencerCalendar calendar={calendar} />
      <RatingList ratings={ratings} />

      {isExpiredOrFilled ? (
        <ExpiredListingBanner
          listingId={listing.id}
          kind={listing.kind}
          categoryId={listing.category_id}
          categoryName={cat?.label ?? "Rural service"}
          suburb={resolvedSuburb}
          postcode={listing.postcode}
          state={listing.state}
          browseHref={cat ? `/services/${cat.slug}` : "/services"}
        />
      ) : listedOnly ? (
        <ListedBusiness
          title={listing.title}
          about={displayDescription}
          number={confirmed?.public_phone ? null : number}
          // A confirmed fencer's card above already has the button.
          jobHref={confirmed ? null : jobHref}
          how={reach ?? "text"}
          othersHref={ready && !reach ? postWorkHref({ work, postcode: listing.postcode }) : null}
          websiteUrl={resolvedWebsite}
        >
          {!ready && <EnquiryForm
            listingId={listing.id}
            businessName={listing.title}
            claimed={false}
            returnTo={`/services/listing/${listing.slug}`}
            notice={enquiryNotice}
            formContext={isFencingCategory ? "fencing_service" : "general_service"}
            defaultOpen={openQuoteByDefault}
          />}
        </ListedBusiness>
      ) : (
        /* Top 1-Click Action Bar — immediate quote jump for all active service offerings,
           plus owner-confirmed direct phone/SMS/email when claimed */
        (!isOwner && listing.kind === "service_offering") ||
        (!isUnclaimedScraped && (phoneDigits || resolvedEmail || resolvedWebsite)) ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-green-300 bg-green-50/70 p-3.5 shadow-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              {!isOwner && listing.kind === "service_offering" && !(noAccount && !jobHref) && (
                <a
                  href={noAccount ? jobHref! : `#${ENQUIRY_ANCHOR}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-green-800"
                >
                  Get a quote ↓
                </a>
              )}
              {!isUnclaimedScraped && phoneDigits && (
                <a
                  href={`tel:${phoneDigits}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-green-700 bg-white px-4 py-2 text-sm font-bold text-green-900 shadow-sm hover:bg-green-100"
                >
                  📞 Call {resolvedPhone}
                </a>
              )}
              {!isUnclaimedScraped && phoneDigits && /^(\+?614|04)\d{8}$/.test(phoneDigits) && (
                <a
                  href={`sms:${phoneDigits}?body=${encodeURIComponent(
                    `Hi ${listing.title}, saw your listing on Outback Connections (${listing.postcode}) — are you available for a quote?`
                  )}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-green-700 bg-white px-3.5 py-2 text-sm font-bold text-green-900 shadow-sm hover:bg-green-100"
                >
                  💬 SMS
                </a>
              )}
              {!isUnclaimedScraped && resolvedEmail && (
                <a
                  href={`mailto:${resolvedEmail}?subject=${encodeURIComponent(
                    `Enquiry via Outback Connections: ${listing.title}`
                  )}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-900 shadow-sm hover:border-green-700"
                >
                  ✉️ Email
                </a>
              )}
              {resolvedWebsite && (
                <a
                  href={resolvedWebsite}
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-900 shadow-sm hover:border-green-700"
                >
                  🌐 Website →
                </a>
              )}
            </div>
          </div>
        ) : null
      )}

      {responded && !isExpiredOrFilled && (
        <p className="mt-2 inline-block rounded-lg border border-green-200 bg-green-50 px-3 py-1 text-sm text-green-900">
          {responded}
        </p>
      )}

      {isOwner && (
        <div className="mt-4 space-y-3">
          {listing.kind === "service_offering" && !isExpiredOrFilled && (
            <Link href={`/dashboard/calendar?listing=${listing.id}`} prefetch={false} className={quietLinkClass}>
              {calendar ? "Update my calendar" : "Set when I'm booked or free"}
            </Link>
          )}
          <OwnerActions listingId={listing.id} listingTitle={listing.title} />
        </div>
      )}

      {!listedOnly && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">
            Description
          </h2>
          <p className="mt-2 whitespace-pre-line text-neutral-800">{displayDescription}</p>
        </section>
      )}

      {detail && !listedOnly && <ServiceDetails detail={detail} />}

      {listedOnly && (
        <ShareListingBar
          title={listing.title}
          path={`/services/listing/${listing.slug}`}
          postcode={listing.postcode}
          state={listing.state}
          badge={cat?.label ?? kindLabel(listing.kind)}
        />
      )}

      {!isExpiredOrFilled && !listedOnly && (
        <>
          <ShareListingBar
            title={listing.title}
            path={`/services/listing/${listing.slug}`}
            postcode={listing.postcode}
            state={listing.state}
            badge={cat?.label ?? kindLabel(listing.kind)}
          />

          <section className="mt-8">
            {confirmed?.public_phone && !listing.user_id ? null : (
              <ContactBlock
                signedIn={!!viewer}
                contactEmail={resolvedEmail}
                contactPhone={resolvedPhone}
                contactBestTime={listing.contact_best_time ?? null}
                websiteUrl={resolvedWebsite}
                signInRedirect={`/services/listing/${listing.slug}`}
                hasEnquiryForm={listing.kind === "service_offering" && !noAccount}
              />
            )}
          </section>

          {!isOwner && listing.kind === "service_offering" && !noAccount && (
            <section className="mt-6">
              <EnquiryForm
                listingId={listing.id}
                businessName={listing.title}
                claimed={!isUnclaimedScraped}
                returnTo={`/services/listing/${listing.slug}`}
                notice={enquiryNotice}
                formContext={isFencingCategory ? "fencing_service" : "general_service"}
                defaultOpen={openQuoteByDefault}
              />
            </section>
          )}
        </>
      )}

      {isExpiredOrFilled && (
        <section className="mt-6 rounded-xl border border-neutral-200 bg-neutral-100 p-4">
          <button
            type="button"
            disabled
            className="w-full cursor-not-allowed rounded-xl bg-neutral-300 px-4 py-2.5 text-sm font-semibold text-neutral-600"
          >
            Quote &amp; Contact Disabled — Listing Expired or Filled
          </button>
        </section>
      )}

      {!listedOnly && <VendorTrustSection
        userId={listing.user_id}
        businessId={listing.business_id}
        listingId={listing.id}
        fallbackTitle={listing.title}
        returnPath={`/services/listing/${listing.slug}`}
        defaultDealType="fencing_service"
        viewerId={viewer?.id ?? null}
        confirmedOn={confirmed?.confirmed_on ?? null}
        showClaimPrompt={false}
        freeLine={freeLine(calendar, sydneyDate())}
      />}

      <TradeOfferCard categorySlug={cat?.slug ?? null} placement="listing" />

      {!isOwner && (
        <div className="mt-8 space-y-3">
          {!listedOnly && (
            <FlagForm
              listingId={listing.id}
              signedIn={!!viewer}
              signInRedirect={`/services/listing/${listing.slug}`}
            />
          )}
          <LegalConcernForm listingId={listing.id} />
        </div>
      )}

      {isUnclaimedScraped && (
        <IsThisYou
          title={listing.title}
          slug={listing.slug}
          businessId={listing.business_id}
          confirmed={!!confirmed}
          sourcePlatform={listing.source_platform}
          sourceHref={listing.source_url ? `/listings/${listing.id}/source` : null}
        />
      )}
    </div>
  );
}

/** Text, call or neither: the number itself never reaches this page. */
async function reachNow(listingId: string): Promise<"text" | "call" | null> {
  const admin = createAdminClient();
  return admin && howToReach(admin, listingId);
}

/**
 * A listing that was superseded (e.g. a staff-entered row migrated into a
 * proper directory row) carries canonical_listing_id. Old URLs 301 to the
 * replacement instead of 404ing, so indexed links and shares keep working.
 */
async function redirectToCanonical(slug: string): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;
  const { data: old } = await admin
    .from("listings")
    .select("canonical_listing_id")
    .eq("slug", slug)
    .maybeSingle();
  if (!old?.canonical_listing_id) return;
  const { data: canon } = await admin
    .from("listings")
    .select("slug, kind, status, expires_at")
    .eq("id", old.canonical_listing_id)
    .maybeSingle();
  if (!canon || canon.status !== "active" || new Date(canon.expires_at) <= new Date()) return;
  permanentRedirect(listingHref(canon.kind, canon.slug));
}

function ServiceDetails({
  detail,
}: {
  detail: {
    direction: string;
    rate_type: string | null;
    rate_amount: number | null;
    travel_willingness: string | null;
  };
}) {
  const rows: Array<{ label: string; value: string }> = [
    {
      label: "Type",
      value: detail.direction === "offering" ? "Service offered" : "Service requested",
    },
  ];
  if (detail.rate_type) {
    rows.push({
      label: "Rate",
      value:
        detail.rate_amount !== null
          ? `$${detail.rate_amount.toLocaleString("en-AU")} ${humaniseRate(detail.rate_type)}`
          : humaniseRate(detail.rate_type),
    });
  }
  if (detail.travel_willingness) {
    rows.push({
      label: "Travel",
      value: humaniseTravel(detail.travel_willingness),
    });
  }

  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">
        Service details
      </h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-neutral-600">{r.label}</dt>
            <dd className="text-neutral-900">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function humaniseRate(s: string): string {
  switch (s) {
    case "hourly":
      return "/ hour";
    case "daily":
      return "/ day";
    case "fixed":
      return "fixed";
    case "per_km":
      return "/ km";
    case "quote":
      return "by quote";
    case "negotiable":
      return "negotiable";
    default:
      return s;
  }
}

function humaniseTravel(s: string): string {
  switch (s) {
    case "postcode_only":
      return "Same postcode only";
    case "within_50km":
      return "Within 50 km";
    case "within_200km":
      return "Within 200 km";
    case "state_wide":
      return "State-wide";
    case "national":
      return "National";
    default:
      return s;
  }
}
