// app/dashboard/admin/hub-queue/page.tsx
// Ali's Everyday Rural Hub Operations Workspace & Josh's Evidence-Based Review Console:
// - Leads with the 6 Everyday Questions (Section 1 of Review Brief)
// - Separates Ali's server-attributed actions from whole-site activity, bulk imports & customer self-service claims (Section 2)
// - Uses Australia/Sydney calendar boundaries ("Today" & "This week") + "Updated when this page loads" timestamp (Section 3)
// - Evaluates Per-Town × Per-Category Readiness Gates with passed / failed / not_checked evidence (Section 4)
// - Previews Dry-Run Duplicate Groups & Quarantined Job-Board Employer Records before any DB mutation (Sections 5 & 7)
// - Reconciles Week 1 Trial Targets to 16–25 well-handled items/shift (Section 8)
// - Places 5-Year Vision & National Conquest Waves in a Secondary Strategy Drawer (Sections 1 & 10)

import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deduplicateDirectoryListings } from "@/lib/directory-records";
import { evaluateJobListingEligibility } from "@/lib/work-board";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { isRuralPostcode } from "@/lib/rural-postcodes";
import { isDirectoryCheckNote } from "@/lib/directory-renewal";
import {
  ALI_DAILY_SCHEDULE,
  ALI_FALLBACK_LADDER,
  ALI_STARTER_QUEUE,
  ALI_TRIAL_TARGETS,
  CENTRAL_WEST_PROMOTION_PACK,
  CENTRAL_WEST_TOWNS,
  FIVE_YEAR_HYPERGROWTH_ROADMAP,
  HUB_SOURCE_REGISTER,
  NATIONAL_CONQUEST_WAVES,
  PRIORITY_HUB_CATEGORIES,
  classifyAndDeduplicateOutreachEvents,
  classifyListingCreationAttribution,
  computeSydneyTimeWindows,
  evaluateAliPerformanceAndFeedback,
  evaluateTownCategoryReadiness,
  isAliProfile,
  type RawOutreachEventRow,
  type TownCategoryListingEvidence,
} from "@/lib/hub-growth-queue";
import {
  DARYL_SALES_EMAIL,
  DARYL_SALES_PHONE,
  OUTBACK_CLIPGUN_BUNDLES,
  OUTBACK_FENCING_AND_ACCESSORY_PRODUCTS,
  PRODUCT_REFERENCE_LAST_CHECKED,
} from "@/lib/outback-products";

export const metadata = {
  title: "Hub operations queue, readiness matrix & hygiene review — Admin — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function HubGrowthQueuePage() {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/signin?next=/dashboard/admin/hub-queue");

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (!profile?.is_admin && !profile?.is_staff) redirect("/dashboard");

  const svc = createAdminClient() ?? supabase;
  const now = new Date();
  const timeWindows = computeSydneyTimeWindows(now);
  const queryErrors: string[] = [];

  const [
    listingsRes,
    outreachWeekRes,
    enquiriesAllRes,
    openEnquiriesRes,
    claimsRes,
    flagsRes,
    staffProfilesRes,
  ] = await Promise.all([
    fetchAllRows((first, last) =>
svc
      .from("listings")
      .select(
        "id, slug, title, description, kind, status, postcode, state, source_url, data_source, source_platform, user_id, business_id, canonical_listing_id, contact_phone, contact_email, created_at, metadata, category:categories(slug, label, pillar), business:businesses(id, trading_name, legal_name, suburb, slug, claim_status, claimed_by, claimed_at, contact_phone, contact_email, website_url), job_details(work_type, pay_type, pay_amount, start_date, duration_text, tickets)"
      )
      .eq("status", "active")
      .is("canonical_listing_id", null)
      .gt("expires_at", timeWindows.nowIso)
        .order("id")
        .range(first, last)
    ),
    fetchAllRows((first, last) =>
svc
      .from("business_outreach_events")
      .select(
        "id, business_id, action, contact_method, outreach_status, note, assigned_to, created_by:actor_user_id, created_at"
      )
      .gte("created_at", timeWindows.rolling7dStartIso)
        .order("id")
        .range(first, last)
    ),
    svc
      .from("listing_enquiries")
      .select("id, status, created_at, forwarded_at")
      .gte("created_at", timeWindows.rolling7dStartIso),
    // Every enquiry still waiting, however old: the backlog is not a 7-day metric.
    fetchAllRows((first, last) =>
svc
      .from("listing_enquiries")
      .select("id, created_at")
      .eq("status", "new")
        .order("id")
        .range(first, last)
    ),
    svc
      .from("claims")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    // Same rule as the flag queue: a listing with uncleared flags on it.
    svc
      .from("listings")
      .select("id", { count: "exact", head: true })
      .gt("flag_count", 0),
    svc
      .from("user_profiles")
      .select("user_id, display_name, trading_name, is_admin, is_staff, directory_contributor")
      .or("is_admin.eq.true,is_staff.eq.true,directory_contributor.eq.true"),
  ]);

  if (listingsRes.error) queryErrors.push(`listings: ${listingsRes.error.message}`);
  if (outreachWeekRes.error)
    queryErrors.push(`business_outreach_events: ${outreachWeekRes.error.message}`);
  if (enquiriesAllRes.error)
    queryErrors.push(`listing_enquiries: ${enquiriesAllRes.error.message}`);
  if (openEnquiriesRes.error)
    queryErrors.push(`listing_enquiries (open): ${openEnquiriesRes.error.message}`);
  if (claimsRes.error) queryErrors.push(`claims: ${claimsRes.error.message}`);
  if (flagsRes.error) queryErrors.push(`listings (flagged): ${flagsRes.error.message}`);

  // Identify Ali's user_id(s) vs other staff user_ids from user_profiles (plus current non-admin staff user if applicable)
  const aliUserIds = new Set<string>();
  const staffUserIds = new Set<string>();
  for (const sp of (staffProfilesRes.data ?? []) as {
    user_id: string;
    display_name: string | null;
    trading_name: string | null;
    is_admin: boolean | null;
    is_staff: boolean | null;
    directory_contributor: boolean | null;
  }[]) {
    staffUserIds.add(sp.user_id);
    if (isAliProfile(sp)) aliUserIds.add(sp.user_id);
  }

  type RawListingRow = {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    kind: string;
    status: string;
    postcode: string | null;
    /** Not a listings column: filled from the linked business below. */
    suburb: string | null;
    state: string | null;
    source_url: string | null;
    data_source: string | null;
    source_platform: string | null;
    user_id: string | null;
    business_id: string | null;
    canonical_listing_id: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    created_at: string | null;
    metadata: Record<string, unknown> | null;
    job_details?: Parameters<typeof evaluateJobListingEligibility>[0]["job_details"];
    category:
      | { slug: string; label: string; pillar?: string }
      | { slug: string; label: string; pillar?: string }[]
      | null;
    business:
      | {
          id: string;
          trading_name: string | null;
          legal_name: string | null;
          suburb: string | null;
          slug: string;
          claim_status: string | null;
          claimed_by: string | null;
          claimed_at: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          website_url: string | null;
        }
      | {
          id: string;
          trading_name: string | null;
          legal_name: string | null;
          suburb: string | null;
          slug: string;
          claim_status: string | null;
          claimed_by: string | null;
          claimed_at: string | null;
          contact_phone: string | null;
          contact_email: string | null;
          website_url: string | null;
        }[]
      | null;
  };

  const allActiveRows = ((listingsRes.data ?? []) as unknown as RawListingRow[])
    .map((r) => {
      const biz = Array.isArray(r.business) ? r.business[0] ?? null : r.business;
      return { ...r, suburb: biz?.suburb ?? null };
    })
    .filter((r) => isRuralPostcode(r.postcode));

  const getCat = (r: RawListingRow) => {
    if (!r.category) return null;
    return Array.isArray(r.category) ? r.category[0] ?? null : r.category;
  };
  const getCatSlug = (r: RawListingRow) => getCat(r)?.slug ?? null;
  const getBiz = (r: RawListingRow) => {
    if (!r.business) return null;
    return Array.isArray(r.business) ? r.business[0] ?? null : r.business;
  };

  // Deduplicate service & freight listings for canonical public counts & dry-run duplicate preview
  const rawServiceRows = allActiveRows.filter((r) => r.kind === "service_offering");
  const rawFreightRows = allActiveRows.filter(
    (r) => r.kind === "freight" || r.kind === "freight_offering"
  );
  const rawJobRows = allActiveRows.filter((r) => r.kind === "job");

  const serviceDedup = deduplicateDirectoryListings(rawServiceRows);
  const freightDedup = deduplicateDirectoryListings(rawFreightRows);

  const uniqueServiceRows = serviceDedup.uniqueListings;
  const uniqueFreightRows = freightDedup.uniqueListings;

  const fencingUniqueCount = uniqueServiceRows.filter(
    (r) => getCatSlug(r) === "fencing-contractor"
  ).length;
  const nonFencingUniqueCount = uniqueServiceRows.filter(
    (r) => getCatSlug(r) !== "fencing-contractor"
  ).length;
  const freightUniqueCount = uniqueFreightRows.length;

  // Separate eligible published job listings from quarantined scraped employer profiles
  const jobEvaluations = rawJobRows.map((r) => {
    const evalResult = evaluateJobListingEligibility({
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      kind: r.kind,
      status: r.status,
      data_source: r.data_source,
      source_platform: r.source_platform,
      source_url: r.source_url,
      user_id: r.user_id,
      metadata: r.metadata,
      category: r.category,
      business: r.business,
      job_details: r.job_details ?? null,
    });
    return { row: r, evalResult };
  });

  const eligibleJobs = jobEvaluations.filter(
    (j) => j.evalResult.eligibleAsVacancyOrWorkerPost
  );
  const quarantinedJobRecords = jobEvaluations.filter(
    (j) => !j.evalResult.eligibleAsVacancyOrWorkerPost
  );

  // Classify listing additions by actor for Today (Sydney) and This Week (Sydney)
  const rowsCreatedThisWeek = allActiveRows.filter(
    (r) => r.created_at && r.created_at >= timeWindows.weekStartIso
  );
  const rowsCreatedToday = allActiveRows.filter(
    (r) => r.created_at && r.created_at >= timeWindows.todayStartIso
  );

  let aliAdditionsToday = 0;
  let aliAdditionsThisWeek = 0;
  let aliAwaitingSourceThisWeek = 0;
  let otherStaffAdditionsThisWeek = 0;
  let otherStaffAwaitingSourceThisWeek = 0;
  let bulkSeedAdditionsThisWeek = 0;
  let customerSelfServiceAdditionsThisWeek = 0;
  let unattributedAdditionsThisWeek = 0;

  for (const r of rowsCreatedToday) {
    const attr = classifyListingCreationAttribution(
      { ...r, created_at: r.created_at ?? timeWindows.nowIso, business: getBiz(r) },
      aliUserIds,
      staffUserIds
    );
    if (attr.actorBucket === "ali" && attr.isVerifiedAddition) {
      aliAdditionsToday += 1;
    }
  }

  for (const r of rowsCreatedThisWeek) {
    const attr = classifyListingCreationAttribution(
      { ...r, created_at: r.created_at ?? timeWindows.nowIso, business: getBiz(r) },
      aliUserIds,
      staffUserIds
    );
    // The row is labelled "Verified", so staff additions still waiting on a source are shown apart.
    if (attr.actorBucket === "ali") {
      if (attr.isVerifiedAddition) aliAdditionsThisWeek += 1;
      else aliAwaitingSourceThisWeek += 1;
    } else if (attr.actorBucket === "other_staff") {
      if (attr.isVerifiedAddition) otherStaffAdditionsThisWeek += 1;
      else otherStaffAwaitingSourceThisWeek += 1;
    }
    else if (attr.actorBucket === "bulk_import_or_seed") bulkSeedAdditionsThisWeek += 1;
    else if (attr.actorBucket === "customer_self_service") customerSelfServiceAdditionsThisWeek += 1;
    else unattributedAdditionsThisWeek += 1;
  }

  // Classify & deduplicate outreach events for Today (Sydney) and This Week (Sydney)
  // Looking at a web page isn't outreach (directory checks), so it doesn't count here.
  const allOutreach7d = ((outreachWeekRes.data ?? []) as unknown as RawOutreachEventRow[]).filter(
    (e) => !isDirectoryCheckNote(e.note)
  );
  const outreachThisWeekRows = allOutreach7d.filter(
    (e) => e.created_at >= timeWindows.weekStartIso
  );
  const outreachTodayRows = allOutreach7d.filter(
    (e) => e.created_at >= timeWindows.todayStartIso
  );

  const outreachTodayClassified = classifyAndDeduplicateOutreachEvents(
    outreachTodayRows,
    aliUserIds,
    staffUserIds
  );
  const outreachWeekClassified = classifyAndDeduplicateOutreachEvents(
    outreachThisWeekRows,
    aliUserIds,
    staffUserIds
  );

  // Enquiries & SLA metrics
  const recentEnquiries = (enquiriesAllRes.data ?? []) as {
    id: string;
    status: string;
    created_at: string;
    forwarded_at: string | null;
  }[];
  const openEnquiries = (openEnquiriesRes.data ?? []) as { id: string; created_at: string }[];
  const openNewEnquiriesCount = openEnquiries.length;
  const overdueEnquiriesOver24h = openEnquiries.filter(
    (e) => e.created_at <= timeWindows.rolling24hStartIso
  ).length;
  const respondedEnquiries7d = recentEnquiries.filter(
    // listing_enquiries statuses are new / forwarded / closed / spam.
    (e) => e.status === "forwarded" || e.status === "closed" || Boolean(e.forwarded_at)
  ).length;
  const pendingClaimsCount = claimsRes.count ?? 0;
  const openFlagsCount = flagsRes.count ?? 0;

  // Per-Town × Per-Category Readiness Matrix for Central West NSW
  const readinessCategories = [
    { slug: "fencing-contractor", label: "Fencing Contractors", minKey: "minimumFencingOptions" as const },
    { slug: "non-fencing-services", label: "Other Rural Services", minKey: "minimumNonFencingServices" as const },
    { slug: "freight-all", label: "Rural Freight Carriers", minKey: "minimumFreightOptions" as const },
  ];

  const townCategoryEvaluations = CENTRAL_WEST_TOWNS.map((townTarget) => {
    const cells = readinessCategories.map((cat) => {
      const matchingRows = allActiveRows.filter((r) => {
        if ((r.postcode ?? "").trim() !== townTarget.postcode) return false;
        if (cat.slug === "fencing-contractor") {
          return r.kind === "service_offering" && getCatSlug(r) === "fencing-contractor";
        }
        if (cat.slug === "non-fencing-services") {
          return r.kind === "service_offering" && getCatSlug(r) !== "fencing-contractor";
        }
        return r.kind === "freight" || r.kind === "freight_offering";
      });

      const evidenceRows: TownCategoryListingEvidence[] = matchingRows.map((r) => {
        const biz = getBiz(r);
        return {
          id: r.id,
          slug: r.slug,
          title: r.title,
          postcode: r.postcode ?? "",
          state: r.state,
          created_at: r.created_at,
          data_source: r.data_source,
          source_url: r.source_url,
          user_id: r.user_id,
          business_id: r.business_id,
          contact_phone: r.contact_phone,
          contact_email: r.contact_email,
          metadata: r.metadata,
          business: biz,
        };
      });

      return evaluateTownCategoryReadiness({
        town: townTarget.town,
        postcode: townTarget.postcode,
        categorySlug: cat.slug,
        categoryLabel: cat.label,
        minimumRequired: townTarget[cat.minKey],
        listings: evidenceRows,
        qaRecord: null,
        now,
      });
    });

    return {
      townTarget,
      cells,
      allCellsPassed: cells.every((c) => c.readyToPromote),
    };
  });

  const anyTownCellReady = townCategoryEvaluations.some((t) => t.allCellsPassed);

  const coachingReport = evaluateAliPerformanceAndFeedback({
    aliListingsAddedToday: aliAdditionsToday,
    aliListingsAddedThisWeek: aliAdditionsThisWeek,
    aliOutreachTouchesToday: outreachTodayClassified.byAli.outboundTouchesTotal,
    aliOutreachTouchesThisWeek: outreachWeekClassified.byAli.outboundTouchesTotal,
    aliAttributedAccountFound: aliUserIds.size > 0,
    listingsAddedLast24h: rowsCreatedToday.length,
    listingsAddedLast7d: rowsCreatedThisWeek.length,
    nonFencingAddedLast7d: rowsCreatedThisWeek.filter(
      (r) => getCatSlug(r) !== "fencing-contractor"
    ).length,
    outreachEventsLast24h: outreachTodayClassified.siteWide.outboundTouchesTotal,
    outreachEventsLast7d: outreachWeekClassified.siteWide.outboundTouchesTotal,
    siteSelfServiceClaimsLast7d: outreachWeekClassified.siteWide.profilesClaimed,
    activeJobsCount: eligibleJobs.length,
    quarantinedScrapedJobRecordsCount: quarantinedJobRecords.length,
    unansweredEnquiriesOver24h: overdueEnquiriesOver24h,
    pendingClaimsCount,
    centralWestFencingCount: fencingUniqueCount,
    totalNonFencingServiceCount: nonFencingUniqueCount,
    totalFreightCount: freightUniqueCount,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      {/* Header + Snapshot Freshness Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Rural Hub Growth Coordinator (Ali) · Everyday Operating Queue &amp; Quality Console
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-neutral-900">
            Daily hub operations, hygiene review &amp; town readiness
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-neutral-700">
            Quality, genuine local demand, and responsive businesses come first. Work through the{" "}
            <strong>six everyday questions</strong> below, keep directory help separate from product
            sales, and hand warm Outback Fencing material enquiries to Daryl.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-neutral-600">
            <span className="rounded bg-neutral-100 px-2.5 py-1 font-medium text-neutral-800">
              {timeWindows.freshnessLabel}: <strong>{timeWindows.sydneyFormattedNow}</strong>{" "}
              (Australia/Sydney)
            </span>
            <Link
              href="/dashboard/admin/hub-queue"
              className="font-semibold text-green-800 underline hover:text-green-950"
            >
              ↻ Refresh snapshot
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <Link
            href="/dashboard/admin/daily-report"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-neutral-800 hover:bg-neutral-50"
          >
            1. Daily SLA report →
          </Link>
          <Link
            href="/dashboard/admin/contractor-outreach"
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-neutral-800 hover:bg-neutral-50"
          >
            2. Outreach &amp; Daryl handoff →
          </Link>
          <Link
            href="/dashboard/directory/add"
            className="rounded-lg bg-green-700 px-3 py-2 text-white hover:bg-green-800"
          >
            + Add verified directory entry
          </Link>
        </div>
      </div>

      {/* Explicit Query Error Banner (Never Silently Turn Errors into 0) */}
      {queryErrors.length > 0 && (
        <div
          role="alert"
          className="mt-6 rounded-xl border-2 border-red-400 bg-red-50 p-4 text-sm text-red-950"
        >
          <p className="font-bold">
            Query error — affected metrics below cannot be trusted as zero until resolved:
          </p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {queryErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* THE SIX EVERYDAY QUESTIONS (Section 1 of Review Brief) */}
      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Today&apos;s 6 operating questions (start here every shift)
          </h2>
          <span className="text-xs text-neutral-600">
            Week 1 capacity trial: <strong>16–25 well-handled items/shift</strong>
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Q1 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">
              Question 1 · Immediate SLA
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              1. What needs a response now?
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-neutral-700">
              <li>
                Overdue enquiries (&gt;24h):{" "}
                <strong
                  className={overdueEnquiriesOver24h > 0 ? "text-red-700" : "text-green-800"}
                >
                  {overdueEnquiriesOver24h}
                </strong>{" "}
                ({openNewEnquiriesCount} open new total)
              </li>
              <li>
                Pending business claims: <strong>{pendingClaimsCount}</strong>
              </li>
              <li>
                Listings with open flags: <strong>{openFlagsCount}</strong>
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <Link href="/dashboard/admin/enquiries" className="text-green-800 underline">
                Open enquiries →
              </Link>
              <Link href="/dashboard/admin/claims" className="text-green-800 underline">
                Claims →
              </Link>
              <Link href="/dashboard/admin/flags" className="text-green-800 underline">
                Flags →
              </Link>
            </div>
          </div>

          {/* Q2 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
              Question 2 · Directory &amp; Job Hygiene (5–8/shift)
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              2. Which public records need checking or correcting?
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-neutral-700">
              <li>
                Duplicate business groups detected:{" "}
                <strong className="text-amber-900">
                  {serviceDedup.duplicateGroups.length + freightDedup.duplicateGroups.length}
                </strong>{" "}
                ({rawServiceRows.length - uniqueServiceRows.length} extra rows suppressed on public
                browse)
              </li>
              <li>
                Scraped employer records excluded from <code>/jobs</code>:{" "}
                <strong className="text-amber-900">{quarantinedJobRecords.length}</strong>
              </li>
            </ul>
            <p className="mt-2 text-[11px] text-neutral-500">
              See the Dry-Run Duplicate &amp; Job Hygiene tables below before any live merge.
            </p>
          </div>

          {/* Q3 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">
              Question 3 · Supply Additions (5–8/shift)
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              3. Which useful businesses should we add next?
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-neutral-700">
              <li>
                Distinct active services: <strong>{fencingUniqueCount}</strong> fencing ·{" "}
                <strong>{nonFencingUniqueCount}</strong> non-fencing
              </li>
              <li>
                Distinct freight carriers: <strong>{freightUniqueCount}</strong>
              </li>
              <li>
                Confirmed live jobs: <strong>{eligibleJobs.length}</strong> (trial: add 1–2/shift)
              </li>
            </ul>
            <div className="mt-3 text-xs font-semibold">
              <Link href="/dashboard/directory/add" className="text-green-800 underline">
                + Add verified Central West business →
              </Link>
            </div>
          </div>

          {/* Q4 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">
              Question 4 · Claim &amp; Availability Outreach (6–10/shift)
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              4. Who is ready to claim or update their profile?
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-neutral-700">
              <li>
                Ali outbound touches today (Sydney):{" "}
                <strong>{outreachTodayClassified.byAli.outboundTouchesTotal}</strong> (trial:{" "}
                {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[0]}–
                {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[1]}/shift)
              </li>
              <li>
                Ali outbound touches this week:{" "}
                <strong>{outreachWeekClassified.byAli.outboundTouchesTotal}</strong>
              </li>
              <li>
                Self-service profile claims this week:{" "}
                <strong>{outreachWeekClassified.siteWide.profilesClaimed}</strong> (counted as
                outcome, not outbound invite)
              </li>
            </ul>
            <div className="mt-3 text-xs font-semibold">
              <Link
                href="/dashboard/admin/contractor-outreach"
                className="text-green-800 underline"
              >
                Open outreach queue →
              </Link>
            </div>
          </div>

          {/* Q5 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">
              Question 5 · Enquiry Outcomes
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              5. Are enquiries reaching responsive businesses?
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-neutral-700">
              <li>
                Enquiries received (last 7d): <strong>{recentEnquiries.length}</strong>
              </li>
              <li>
                Replied / forwarded (last 7d): <strong>{respondedEnquiries7d}</strong>
              </li>
              <li>
                Waiting &gt;24h:{" "}
                <strong
                  className={overdueEnquiriesOver24h > 0 ? "text-red-700" : "text-green-800"}
                >
                  {overdueEnquiriesOver24h}
                </strong>
              </li>
            </ul>
            <div className="mt-3 text-xs font-semibold">
              <Link href="/dashboard/admin/daily-report" className="text-green-800 underline">
                Inspect enquiry delivery &amp; SLA →
              </Link>
            </div>
          </div>

          {/* Q6 */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-green-800">
              Question 6 · Evidence-Based Promotion Readiness
            </p>
            <h3 className="mt-1 text-base font-bold text-neutral-900">
              6. Which local markets are genuinely ready to promote?
            </h3>
            <p className="mt-2 text-xs text-neutral-700">
              Evaluated per-town × per-category below (Orange, Bathurst, Dubbo, Parkes, Forbes,
              Cowra, Mudgee). Never pools towns together and never assumes freshness or QA checks.
            </p>
            <p className="mt-2 text-xs font-semibold text-amber-900">
              {anyTownCellReady
                ? "Select cells ready for Josh sign-off"
                : "In progress — complete source URL, 60-day freshness & mobile QA checks below"}
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 2: ATTRIBUTED ACTIVITY VS WHOLE-SITE ACTIVITY (No Gamified /100 Score) */}
      <section className="mt-8 rounded-2xl border border-green-300 bg-green-50/50 p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span
              className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase ${
                coachingReport.overallPaceStatus === "ON_TRACK"
                  ? "bg-green-800 text-white"
                  : coachingReport.overallPaceStatus === "SLA_URGENT_FIRST"
                    ? "bg-red-700 text-white"
                    : "bg-amber-200 text-amber-950"
              }`}
            >
              Shift Trial Status · {coachingReport.overallPaceStatus.replace(/_/g, " ")}
            </span>
            <h2 className="mt-2 text-lg font-bold text-neutral-900">
              {coachingReport.headlineVerdict}
            </h2>
            <p className="mt-1 text-xs text-neutral-700">{coachingReport.attributionNotice}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs text-neutral-700">
            <div>
              <strong>Today window:</strong> since 00:00 ({timeWindows.sydneyDateString} Sydney)
            </div>
            <div>
              <strong>This week window:</strong> since Monday 00:00 (Australia/Sydney)
            </div>
          </div>
        </div>

        {/* Attributed vs Site-Wide Breakdown Table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2.5">Activity Metric</th>
                <th className="px-3 py-2.5">Attributed to Ali (Today / This Week)</th>
                <th className="px-3 py-2.5">Other Staff (This Week)</th>
                <th className="px-3 py-2.5">Customer Self-Service / Claims</th>
                <th className="px-3 py-2.5">Bulk Import / Unattributed</th>
                <th className="px-3 py-2.5">Week 1 Shift Trial Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              <tr>
                <td className="px-3 py-2.5 font-semibold text-neutral-900">
                  Verified Directory / Job Additions
                </td>
                <td className="px-3 py-2.5 font-bold text-green-900">
                  {aliAdditionsToday} today · {aliAdditionsThisWeek} this week
                  {aliAwaitingSourceThisWeek > 0 && (
                    <span className="block font-normal text-neutral-600">
                      {aliAwaitingSourceThisWeek} more need a source link
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  {otherStaffAdditionsThisWeek}
                  {otherStaffAwaitingSourceThisWeek > 0 && (
                    <span className="block text-neutral-600">
                      {otherStaffAwaitingSourceThisWeek} more need a source link
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">{customerSelfServiceAdditionsThisWeek}</td>
                <td className="px-3 py-2.5 text-neutral-500">
                  {bulkSeedAdditionsThisWeek} seed · {unattributedAdditionsThisWeek} unattributed
                </td>
                <td className="px-3 py-2.5">
                  {ALI_TRIAL_TARGETS.dailyVerifiedAdditionsRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyVerifiedAdditionsRange[1]} businesses/shift (+{" "}
                  {ALI_TRIAL_TARGETS.dailyGenuineJobsRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyGenuineJobsRange[1]} jobs)
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-semibold text-neutral-900">
                  Outbound Outreach Touches (Invites + Calls)
                </td>
                <td className="px-3 py-2.5 font-bold text-green-900">
                  {outreachTodayClassified.byAli.outboundTouchesTotal} today ·{" "}
                  {outreachWeekClassified.byAli.outboundTouchesTotal} this week
                  <div className="font-normal text-neutral-500">
                    ({outreachWeekClassified.byAli.invitationsSent} invites,{" "}
                    {outreachWeekClassified.byAli.callsAttempted} call attempts,{" "}
                    {outreachWeekClassified.byAli.conversationsCompleted} conversations)
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  {outreachWeekClassified.byOtherStaff.outboundTouchesTotal}
                </td>
                <td className="px-3 py-2.5 text-neutral-500">
                  — (Claims counted below as outcomes)
                </td>
                <td className="px-3 py-2.5 text-neutral-500">
                  {outreachWeekClassified.unattributedHistorical.outboundTouchesTotal} unattributed
                  {outreachWeekClassified.duplicatesSuppressedCount > 0 &&
                    ` (${outreachWeekClassified.duplicatesSuppressedCount} retry duplicates suppressed)`}
                </td>
                <td className="px-3 py-2.5">
                  {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[1]} quality touches/shift
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-semibold text-neutral-900">
                  Outcomes: Profiles Claimed (`joined`) &amp; Replies
                </td>
                <td className="px-3 py-2.5">
                  {outreachWeekClassified.byAli.repliesReceived} replies ·{" "}
                  {outreachWeekClassified.byAli.availabilityConfirmed} availability confirmed
                </td>
                <td className="px-3 py-2.5">
                  {outreachWeekClassified.byOtherStaff.repliesReceived} replies
                </td>
                <td className="px-3 py-2.5 font-semibold text-green-800">
                  {outreachWeekClassified.siteWide.profilesClaimed} profile claim(s) (`joined`)
                </td>
                <td className="px-3 py-2.5 text-neutral-500">
                  {outreachWeekClassified.unattributedHistorical.profilesClaimed} historical
                </td>
                <td className="px-3 py-2.5">Tracked as outcome (never as an outbound invite)</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Directives + Josh's Draft Note to Ali */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-green-200 bg-white p-4 text-xs">
            <p className="font-bold uppercase tracking-wide text-green-900">
              Today&apos;s Priority Focus for Ali
            </p>
            <ul className="mt-2 space-y-2 text-neutral-800">
              {coachingReport.nextThreeDirectivesForAli.map((d) => (
                <li key={d} className="rounded-lg bg-green-50/70 p-2.5 font-medium">
                  {d}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs">
            <p className="font-bold uppercase tracking-wide text-neutral-700">
              Draft Shift Note for Josh to Review Before Sending to Ali (Requires Josh Sign-Off)
            </p>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-sans text-xs text-neutral-800">
              {coachingReport.copyPasteFeedbackForJoshToSendAli}
            </pre>
          </div>
        </div>
      </section>

      {/* SECTION 4: PER-TOWN × PER-CATEGORY READINESS MATRIX (Evidence-Based, Never Pooled) */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Per-Town × Per-Category Promotion Readiness Matrix (Central West NSW)
          </h2>
          <span className="text-xs text-neutral-500">
            Statuses: <strong className="text-green-800">passed</strong> ·{" "}
            <strong className="text-red-700">failed</strong> ·{" "}
            <strong className="text-amber-800">not_checked</strong> (never hardcoded)
          </span>
        </div>
        <p className="mt-1 text-sm text-neutral-600">
          Each town × category cell is evaluated independently. Plentiful Orange listings never hide
          a gap in Bathurst, duplicate listings for the same business are excluded from coverage
          counts, null or search <code>source_url</code> rows fail unless owner-claimed, and 60-day
          freshness &amp; mobile QA checks require real timestamps.
        </p>

        <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2.5">Town (Postcode)</th>
                <th className="px-3 py-2.5">Category Pillar</th>
                <th className="px-3 py-2.5">Distinct Verified / Target</th>
                <th className="px-3 py-2.5">1. Supply Minimum</th>
                <th className="px-3 py-2.5">2. Source URL / Claim</th>
                <th className="px-3 py-2.5">3. 60-Day Freshness</th>
                <th className="px-3 py-2.5">4. Mobile &amp; Enquiry QA</th>
                <th className="px-3 py-2.5">Cell Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {townCategoryEvaluations.flatMap(({ townTarget, cells }) =>
                cells.map((cell, idx) => {
                  const badgeClass = (st: "passed" | "failed" | "not_checked" | "manual_override") =>
                    st === "passed" || st === "manual_override"
                      ? "bg-green-100 text-green-900"
                      : st === "failed"
                        ? "bg-red-100 text-red-900"
                        : "bg-amber-100 text-amber-900";
                  return (
                    <tr key={`${townTarget.postcode}-${cell.categorySlug}`}>
                      <td className="px-3 py-2 font-semibold text-neutral-900">
                        {idx === 0 ? (
                          <>
                            {townTarget.town}{" "}
                            <span className="font-mono text-neutral-500">
                              ({townTarget.postcode})
                            </span>
                          </>
                        ) : (
                          <span className="text-neutral-400">↳ {townTarget.town}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-medium text-neutral-800">
                        {cell.categoryLabel}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        <strong>{cell.distinctVerifiedBusinessCount}</strong> /{" "}
                        {cell.minimumRequired}
                        {cell.duplicateListingsExcluded > 0 && (
                          <span className="ml-1 text-[11px] text-amber-800">
                            (-{cell.duplicateListingsExcluded} dup)
                          </span>
                        )}
                      </td>
                      {cell.checks.map((chk) => (
                        <td key={chk.key} className="px-3 py-2">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${badgeClass(
                              chk.status
                            )}`}
                          >
                            {chk.status.replace("_", " ")}
                          </span>
                          <div className="mt-0.5 text-[11px] text-neutral-600">{chk.evidence}</div>
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${badgeClass(
                              cell.overallStatus
                            )}`}
                          >
                            {cell.readyToPromote ? "Ready" : cell.overallStatus.replace("_", " ")}
                          </span>
                          {!cell.readyToPromote && (
                            <Link
                              href={`/dashboard/directory/add?vertical=${
                                cell.categorySlug === "freight-all" ? "freight" : "service"
                              }${
                                cell.categorySlug === "fencing-contractor"
                                  ? "&category=fencing-contractor"
                                  : ""
                              }&postcode=${townTarget.postcode}&suburb=${encodeURIComponent(
                                townTarget.town
                              )}&state=${townTarget.state}`}
                              className="rounded border border-green-700 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-green-800 hover:bg-green-50"
                            >
                              + Add
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTIONS 5 & 7: DRY-RUN HYGIENE PREVIEW (Duplicates & Quarantined Job Records) */}
      <section className="mt-10 grid gap-6 lg:grid-cols-2">
        {/* Duplicate Business Groups Dry-Run Preview */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-neutral-900">
              Dry-Run Duplicate Business Groups ({serviceDedup.duplicateGroups.length})
            </h2>
            <span className="rounded bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950">
              Non-destructive preview · Requires Josh sign-off to merge
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-700">
            Public browse pages and coverage counts automatically show only the single best canonical
            record per business. Review these pairs before running any permanent database merge:
          </p>
          <div className="mt-3 space-y-2.5 text-xs">
            {serviceDedup.duplicateGroups.length === 0 ? (
              <p className="text-neutral-600">No duplicate business groups detected.</p>
            ) : (
              serviceDedup.duplicateGroups.map((group) => (
                <div
                  key={group.groupKey}
                  className="rounded-lg border border-amber-200 bg-white p-3"
                >
                  <p className="font-bold text-neutral-900">
                    Keep canonical:{" "}
                    <Link
                      href={`/services/listing/${group.canonical.slug}`}
                      className="text-green-800 underline"
                    >
                      {group.canonical.title}
                    </Link>{" "}
                    <span className="font-mono text-[11px] font-normal text-neutral-500">
                      (slug: {group.canonical.slug} · {group.canonical.postcode})
                    </span>
                  </p>
                  <p className="mt-1 text-neutral-600">
                    Suppressed duplicate row(s):{" "}
                    {group.duplicates.map((d) => `${d.slug} (${d.id.slice(0, 8)})`).join(", ")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-900">
                    Match basis: {group.matchBasis} · {group.proposedAction}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Quarantined Job-Board Employer Records Dry-Run Preview */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-neutral-900">
              Quarantined Job-Board Employer Records ({quarantinedJobRecords.length})
            </h2>
            <span className="rounded bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-950">
              Excluded from /jobs &amp; active vacancy counts
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-700">
            These scraped directory profiles have <code>kind = &apos;job&apos;</code> without a
            confirmed open role or employer permission. They are hidden from <code>/jobs</code> until
            Ali confirms a genuine vacancy or reclassifies them:
          </p>
          <div className="mt-3 space-y-2.5 text-xs">
            {quarantinedJobRecords.length === 0 ? (
              <p className="text-neutral-600">
                All active job rows have confirmed role details.
              </p>
            ) : (
              quarantinedJobRecords.map(({ row, evalResult }) => (
                <div key={row.id} className="rounded-lg border border-amber-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/jobs/${row.slug}`}
                      className="font-bold text-neutral-900 underline hover:text-green-800"
                    >
                      {row.title}
                    </Link>
                    <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[10px] text-neutral-700">
                      {row.suburb} {row.postcode} · cat: {getCatSlug(row)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-amber-900">
                    Why excluded: {evalResult.reason}
                  </p>
                  <p className="mt-0.5 text-[11px] text-neutral-600">
                    Recommended action: <strong>{evalResult.recommendedReviewAction}</strong>{" "}
                    (Source: {row.source_url ?? "none"})
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* SECTION 8: RECONCILED 5-DAY STARTER QUEUE (A01 - A06) & DAILY SCHEDULE */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Week 1 capacity trial queue (`A01`–`A06` · 16–25 well-handled items/shift)
          </h2>
          <span className="text-xs text-neutral-500">
            Task states: Ready · In progress · Needs review · Blocked · Completed
          </span>
        </div>
        <p className="mt-1 text-sm text-neutral-600">
          Work these six structured tasks in order across Days 1–5. Measure time required and
          quality of results before increasing daily volume.
        </p>

        <div className="mt-4 space-y-4">
          {ALI_STARTER_QUEUE.map((task) => (
            <article
              key={task.id}
              className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-green-800 px-2 py-0.5 text-xs font-bold text-white">
                    {task.code}
                  </span>
                  <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-800">
                    {task.day} · {task.priority}
                  </span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    Status: {task.defaultStatus}
                  </span>
                  <span className="text-xs text-neutral-500">
                    Owner: <strong>{task.owner}</strong> · Due: {task.dueDate}
                  </span>
                </div>
                <Link
                  href={task.workspaceHref}
                  className="rounded-lg border border-green-700 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-900 hover:bg-green-100"
                >
                  Open workspace →
                </Link>
              </div>

              <h3 className="mt-2 text-base font-bold text-neutral-900">{task.title}</h3>
              <p className="mt-1 text-sm text-neutral-700">{task.description}</p>

              <div className="mt-3 grid gap-2 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700 sm:grid-cols-3">
                <div>
                  <span className="font-semibold text-neutral-900">Category &amp; Region:</span>{" "}
                  {task.categorySlug} · {task.region}
                </div>
                <div>
                  <span className="font-semibold text-neutral-900">Expected Result:</span>{" "}
                  {task.expectedResult}
                </div>
                <div>
                  <span className="font-semibold text-neutral-900">Next Action:</span>{" "}
                  {task.nextAction}
                </div>
              </div>
              <p className="mt-2 text-xs text-neutral-500">
                <strong>If blocked:</strong> {task.fallbackWhenBlocked}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Reconciled Daily Time Budget & Fallback Ladder */}
      <section className="mt-10 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Daily shift schedule (6 hours core blocks · 16–25 items/shift)
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            Reconciled time budget so per-record verification, official website checks, and personalised
            1-to-1 outreach fit comfortably inside a real shift:
          </p>
          <div className="mt-4 space-y-3">
            {ALI_DAILY_SCHEDULE.map((b) => (
              <div
                key={b.blockNumber}
                className="rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-green-800">
                    Block {b.blockNumber} · {b.timeAllocation}
                  </span>
                  <Link
                    href={b.primaryRoute}
                    className="text-xs font-semibold text-green-800 underline"
                  >
                    {b.primaryRoute} →
                  </Link>
                </div>
                <h3 className="mt-1 text-sm font-bold text-neutral-900">{b.title}</h3>
                <p className="mt-1 text-xs text-neutral-700">{b.description}</p>
                <p className="mt-2 text-xs font-medium text-neutral-600">
                  Done when: {b.completionStandard}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-xl font-bold text-neutral-900">Fallback ladder (never stall)</h2>
          <p className="mt-1 text-sm text-neutral-600">
            What to switch to immediately when waiting on someone else:
          </p>
          <div className="mt-4 space-y-3">
            {ALI_FALLBACK_LADDER.map((item) => (
              <div
                key={item.whenBlockedBy}
                className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-xs"
              >
                <p className="font-bold text-amber-950">When: {item.whenBlockedBy}</p>
                <p className="mt-1 text-neutral-800">
                  <strong>Switch to:</strong> {item.switchImmediatelyTo}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Approved Source Register */}
      <section className="mt-10">
        <h2 className="text-xl font-bold text-neutral-900">
          Approved source register &amp; privacy guardrails
        </h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2.5">Source</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Allowed Method</th>
                <th className="px-3 py-2.5">Reuse &amp; Provenance Rule</th>
                <th className="px-3 py-2.5">Rate / Volume Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {HUB_SOURCE_REGISTER.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-semibold text-neutral-900">
                    {s.sourceName}
                    <div className="font-mono text-[11px] font-normal text-neutral-500">
                      {s.domainOrScope}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                        s.status === "approved"
                          ? "bg-green-100 text-green-900"
                          : s.status === "review_required"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-red-100 text-red-900"
                      }`}
                    >
                      {s.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px]">{s.allowedMethod}</td>
                  <td className="px-3 py-2 text-neutral-700">{s.reuseAndRobotsBasis}</td>
                  <td className="px-3 py-2 text-neutral-600">{s.rateLimitAndVolumeRule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Organic Regional Promotion Pack */}
      <section className="mt-10 rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Organic regional promotion pack: {CENTRAL_WEST_PROMOTION_PACK.title}
          </h2>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              anyTownCellReady
                ? "bg-green-100 text-green-900"
                : "bg-amber-100 text-amber-900"
            }`}
          >
            {anyTownCellReady
              ? "Readiness Gate: Select cells ready for Josh sign-off"
              : "Readiness Gate: Complete town × category checks above before promoting"}
          </span>
        </div>
        <p className="mt-1 text-xs text-neutral-600">
          Organic community distribution only (no paid ad spend authorized). Target towns:{" "}
          {CENTRAL_WEST_PROMOTION_PACK.targetRegion}
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Community Group Post Copy (Requires Josh/Jess Sign-Off Before Posting)
            </p>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-sans text-xs text-neutral-800">
              {CENTRAL_WEST_PROMOTION_PACK.communityGroupDraftCopy}
            </pre>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              1-to-1 Business Profile Claim Invite Copy (No Product Pitch)
            </p>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-3 font-sans text-xs text-neutral-800">
              {CENTRAL_WEST_PROMOTION_PACK.contractorDirectInviteSnippet}
            </pre>
          </div>
        </div>
      </section>

      {/* Centralised Outback Fencing Product Reference & Daryl Handoff */}
      <section className="mt-10 rounded-xl border border-green-200 bg-green-50/40 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold text-neutral-900">
            Outback Fencing &amp; Steel Supplies reference &amp; Daryl handoff rules
          </h2>
          <span className="text-xs text-neutral-500">
            Centralised in <code>lib/outback-products.ts</code> · Last checked:{" "}
            {PRODUCT_REFERENCE_LAST_CHECKED} · All prices AUD inc GST
          </span>
        </div>
        <p className="mt-1 text-sm text-neutral-700">
          When a fencing contractor or landholder asks about Clip Guns, C24 clips, mesh, pickets, or
          gates: share the verified product link or click{" "}
          <strong>Hand Product Enquiry to Daryl</strong> in{" "}
          <Link href="/dashboard/admin/contractor-outreach" className="font-semibold underline">
            Contractor Outreach
          </Link>{" "}
          (Daryl Kennewell: <strong>{DARYL_SALES_PHONE}</strong> · {DARYL_SALES_EMAIL}). Never invent
          freight quotes, bulk discounts, or lead times.
        </p>

        <h3 className="mt-4 text-sm font-bold text-neutral-900">
          Clip Gun Bundles (Australia Hierarchy: Lead with Full Kit $1,699; Skin Only $1,499 LAST)
        </h3>
        <div className="mt-2 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2">Rank</th>
                <th className="px-3 py-2">Bundle</th>
                <th className="px-3 py-2">Price (AUD inc GST)</th>
                <th className="px-3 py-2">Verified Box Inclusions</th>
                <th className="px-3 py-2">Compatibility / Caveat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {OUTBACK_CLIPGUN_BUNDLES.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2 font-mono">{b.merchandisingRank}</td>
                  <td className="px-3 py-2 font-semibold text-neutral-900">
                    <a
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-green-800"
                    >
                      {b.name}
                    </a>
                  </td>
                  <td className="px-3 py-2 font-bold text-green-800">
                    {b.priceAudIncGstDisplay}
                  </td>
                  <td className="px-3 py-2 text-neutral-700">{b.inclusionsSummary}</td>
                  <td className="px-3 py-2 text-neutral-600">
                    {b.compatibilityOrSpecNote}
                    {b.staffCaveat && (
                      <div className="mt-1 font-medium text-amber-900">{b.staffCaveat}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="mt-4 text-sm font-bold text-neutral-900">
          Clips, Adaptors, Mesh, Pickets &amp; Gates (Including Live Storefront Caveats)
        </h3>
        <div className="mt-2 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Price / Path (AUD inc GST)</th>
                <th className="px-3 py-2">Verified Spec</th>
                <th className="px-3 py-2">Mandatory Staff Caveat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {OUTBACK_FENCING_AND_ACCESSORY_PRODUCTS.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2 font-semibold text-neutral-900">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline hover:text-green-800"
                    >
                      {p.name}
                    </a>
                  </td>
                  <td className="px-3 py-2 font-bold text-green-800">
                    {p.priceAudIncGstDisplay}
                  </td>
                  <td className="px-3 py-2 text-neutral-700">{p.inclusionsSummary}</td>
                  <td className="px-3 py-2 text-amber-900">{p.staffCaveat ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECONDARY STRATEGY DRAWER (Sections 1 & 10: Long-Term 5-Year Vision & Regional Waves) */}
      <section className="mt-10">
        <details className="rounded-xl border border-neutral-300 bg-neutral-50 p-5">
          <summary className="cursor-pointer text-base font-bold text-neutral-800">
            Secondary strategy drawer: Long-term 5-year ambition &amp; future regional expansion waves
            (optional strategy view — not daily targets or financial forecasts)
          </summary>
          <div className="mt-4 space-y-6 border-t border-neutral-200 pt-4 text-xs text-neutral-700">
            <p>
              This section preserves our long-term national ambition across regional corridors while
              keeping daily operations grounded in verified Central West quality, responsive
              businesses, and genuine local enquiries.
            </p>

            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Priority Category Growth Horizon (Baseline → 30-Day → Year 1 Ambition)
              </h3>
              <div className="mt-2 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="px-3 py-2">Category / Pillar</th>
                      <th className="px-3 py-2">20 Oct Baseline</th>
                      <th className="px-3 py-2">30-Day Target</th>
                      <th className="px-3 py-2">Year 1 Ambition</th>
                      <th className="px-3 py-2">Rural Utility</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {PRIORITY_HUB_CATEGORIES.map((c) => (
                      <tr key={c.slug}>
                        <td className="px-3 py-2 font-semibold text-neutral-900">{c.label}</td>
                        <td className="px-3 py-2 font-mono">{c.auditBaselineCount}</td>
                        <td className="px-3 py-2 font-mono">{c.thirtyDayTargetCount}</td>
                        <td className="px-3 py-2 font-mono">{c.yearOneTargetCount}</td>
                        <td className="px-3 py-2">{c.whyFarmersAndWorkersNeedIt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Sequential Regional Expansion Waves (`Wave 1` → `Wave 6`)
              </h3>
              <div className="mt-2 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {NATIONAL_CONQUEST_WAVES.map((w) => (
                  <div
                    key={w.waveId}
                    className="rounded-lg border border-neutral-200 bg-white p-3"
                  >
                    <p className="font-bold text-green-900">
                      {w.waveId} · {w.stateScope} ({w.timeframe})
                    </p>
                    <p className="mt-1 font-semibold text-neutral-900">{w.waveTitle}</p>
                    <p className="mt-1 text-neutral-600">Towns: {w.targetTowns.join(", ")}</p>
                    <p className="mt-1 text-[11px] text-neutral-500">{w.unlockCriteria}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                5-Year Strategic Roadmap (Long-Term Ambition)
              </h3>
              <div className="mt-2 overflow-x-auto rounded-lg border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
                    <tr>
                      <th className="px-3 py-2">Horizon</th>
                      <th className="px-3 py-2">Quality Focus</th>
                      <th className="px-3 py-2">Ali&apos;s Operating Focus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {FIVE_YEAR_HYPERGROWTH_ROADMAP.map((stage) => (
                      <tr key={stage.year}>
                        <td className="px-3 py-2 font-bold text-green-900">
                          {stage.year}: {stage.headline}
                        </td>
                        <td className="px-3 py-2">{stage.northStarMetric}</td>
                        <td className="px-3 py-2">{stage.aliOperatingFocus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </details>
      </section>

      <p className="mt-8 text-xs text-neutral-500">
        <Link href="/dashboard" className="underline">
          ← Back to dashboard
        </Link>
      </p>
    </div>
  );
}
