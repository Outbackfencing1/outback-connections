import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestTimestamp } from "@/lib/request-time";
import { isEligiblePublishedJobListing } from "@/lib/work-board";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { isRuralPostcode } from "@/lib/rural-postcodes";
import { isDirectoryCheckNote } from "@/lib/directory-renewal";
import {
  ALI_DAILY_SCHEDULE,
  ALI_STARTER_QUEUE,
  ALI_TRIAL_TARGETS,
  classifyAndDeduplicateOutreachEvents,
  classifyListingCreationAttribution,
  computeSydneyTimeWindows,
  evaluateAliPerformanceAndFeedback,
  isAliProfile,
  type RawOutreachEventRow,
} from "@/lib/hub-growth-queue";
import FencingJobsPanel from "@/components/admin/FencingJobsPanel";
import { fencingJobs } from "@/lib/fencing-job-list";
import { signOut } from "./actions";

export const metadata = {
  title: "Dashboard — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/signin?next=/dashboard");

  const user = data.user;
  const createdAt = user.created_at ? new Date(user.created_at) : null;
  const now = await requestTimestamp();
  const nowDate = new Date(now);
  const timeWindows = computeSydneyTimeWindows(nowDate);
  const ageMs = createdAt ? now - createdAt.getTime() : 0;
  const ageHours = Math.floor(ageMs / (1000 * 60 * 60));
  const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));

  // Quick listings count (RLS lets owners read their own)
  const { count } = await supabase
    .from("listings")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff, directory_contributor")
    .eq("user_id", user.id)
    .maybeSingle();
  const isAdmin = !!profile?.is_admin;
  const isStaff = isAdmin || !!profile?.is_staff;
  const canAddDirectory = isStaff || !!profile?.directory_contributor;

  let liveCoach: ReturnType<typeof evaluateAliPerformanceAndFeedback> | null = null;
  let aliAdditionsToday = 0;
  let aliAdditionsThisWeek = 0;
  let siteAdditionsThisWeek = 0;
  let aliOutreachToday = 0;
  let aliOutreachThisWeek = 0;
  let siteClaimsThisWeek = 0;
  let activeJobsCount = 0;
  let overdueEnquiriesOver24h = 0;
  const queryErrors: string[] = [];

  if (isStaff || canAddDirectory) {
    const svc = createAdminClient() ?? supabase;

    const [listingsRes, outreachRes, enquiriesRes, staffProfilesRes] = await Promise.all([
      fetchAllRows((first, last) =>
svc
        .from("listings")
        .select(
          "id, slug, title, description, kind, status, postcode, data_source, source_platform, source_url, user_id, created_at, metadata, category:categories(slug, pillar), business:businesses(claim_status, claimed_by, website_url), job_details(work_type, pay_type, pay_amount, start_date, duration_text, tickets)"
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
        .select("id", { count: "exact", head: true })
        .eq("status", "new")
        .lte("created_at", timeWindows.rolling24hStartIso),
      svc
        .from("user_profiles")
        .select("user_id, display_name, trading_name, is_admin, is_staff, directory_contributor")
        .or("is_admin.eq.true,is_staff.eq.true,directory_contributor.eq.true"),
    ]);

    if (listingsRes.error) queryErrors.push(`listings: ${listingsRes.error.message}`);
    if (outreachRes.error) queryErrors.push(`outreach_events: ${outreachRes.error.message}`);
    if (enquiriesRes.error) queryErrors.push(`listing_enquiries: ${enquiriesRes.error.message}`);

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

    type RowShape = {
      id: string;
      slug: string;
      title: string;
      summary: string | null;
      description: string | null;
      kind: string;
      status: string;
      postcode: string | null;
      data_source: string | null;
      source_url: string | null;
      user_id: string | null;
      created_at: string | null;
      metadata: Record<string, unknown> | null;
      source_platform?: string | null;
      job_details?: Parameters<typeof isEligiblePublishedJobListing>[0]["job_details"];
      category: { slug: string; pillar?: string } | { slug: string; pillar?: string }[] | null;
      business:
        | {
            claim_status: string | null;
            claimed_by: string | null;
            website_url: string | null;
          }
        | {
            claim_status: string | null;
            claimed_by: string | null;
            website_url: string | null;
          }[]
        | null;
    };

    const rows = ((listingsRes.data ?? []) as unknown as RowShape[]).filter((r) =>
      isRuralPostcode(r.postcode)
    );
    const getCat = (r: RowShape) =>
      !r.category ? null : Array.isArray(r.category) ? r.category[0] ?? null : r.category;
    const getBiz = (r: RowShape) =>
      !r.business ? null : Array.isArray(r.business) ? r.business[0] ?? null : r.business;

    const rowsToday = rows.filter((r) => r.created_at && r.created_at >= timeWindows.todayStartIso);
    const rowsWeek = rows.filter((r) => r.created_at && r.created_at >= timeWindows.weekStartIso);
    siteAdditionsThisWeek = rowsWeek.length;

    for (const r of rowsToday) {
      const attr = classifyListingCreationAttribution(
        { ...r, created_at: r.created_at ?? timeWindows.nowIso, business: getBiz(r) },
        aliUserIds,
        staffUserIds
      );
      if (attr.actorBucket === "ali" && attr.isVerifiedAddition) aliAdditionsToday += 1;
    }
    for (const r of rowsWeek) {
      const attr = classifyListingCreationAttribution(
        { ...r, created_at: r.created_at ?? timeWindows.nowIso, business: getBiz(r) },
        aliUserIds,
        staffUserIds
      );
      if (attr.actorBucket === "ali" && attr.isVerifiedAddition) aliAdditionsThisWeek += 1;
    }

    activeJobsCount = rows.filter((r) => {
      if (r.kind !== "job") return false;
      return isEligiblePublishedJobListing({
        id: r.id,
        slug: r.slug,
        title: r.title,
        description: r.description,
        kind: r.kind,
        status: r.status,
        data_source: r.data_source,
        source_platform: r.source_platform ?? null,
        source_url: r.source_url,
        user_id: r.user_id,
        metadata: r.metadata,
        category: r.category,
        business: r.business,
        job_details: r.job_details ?? null,
      });
    }).length;

    // Directory checks aren't outreach, so the scoreboard leaves them out.
    const outreachRows = ((outreachRes.data ?? []) as unknown as RawOutreachEventRow[]).filter(
      (e) => !isDirectoryCheckNote(e.note)
    );
    const outreachToday = classifyAndDeduplicateOutreachEvents(
      outreachRows.filter((e) => e.created_at >= timeWindows.todayStartIso),
      aliUserIds,
      staffUserIds
    );
    const outreachWeek = classifyAndDeduplicateOutreachEvents(
      outreachRows.filter((e) => e.created_at >= timeWindows.weekStartIso),
      aliUserIds,
      staffUserIds
    );

    aliOutreachToday = outreachToday.byAli.outboundTouchesTotal;
    aliOutreachThisWeek = outreachWeek.byAli.outboundTouchesTotal;
    siteClaimsThisWeek = outreachWeek.siteWide.profilesClaimed;
    overdueEnquiriesOver24h = enquiriesRes.count ?? 0;

    liveCoach = evaluateAliPerformanceAndFeedback({
      aliListingsAddedToday: aliAdditionsToday,
      aliListingsAddedThisWeek: aliAdditionsThisWeek,
      aliOutreachTouchesToday: aliOutreachToday,
      aliOutreachTouchesThisWeek: aliOutreachThisWeek,
      aliAttributedAccountFound: aliUserIds.size > 0,
      listingsAddedLast24h: rowsToday.length,
      listingsAddedLast7d: siteAdditionsThisWeek,
      nonFencingAddedLast7d: rowsWeek.filter(
        (r) => getCat(r)?.slug !== "fencing-contractor"
      ).length,
      outreachEventsLast24h: outreachToday.siteWide.outboundTouchesTotal,
      outreachEventsLast7d: outreachWeek.siteWide.outboundTouchesTotal,
      siteSelfServiceClaimsLast7d: siteClaimsThisWeek,
      activeJobsCount,
      unansweredEnquiriesOver24h: overdueEnquiriesOver24h,
      pendingClaimsCount: 0,
      centralWestFencingCount: 0,
      totalNonFencingServiceCount: rows.filter(
        (r) => r.kind === "service_offering" && getCat(r)?.slug !== "fencing-contractor"
      ).length,
      totalFreightCount: rows.filter(
        (r) => r.kind === "freight" || r.kind === "freight_offering"
      ).length,
    });
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
      <p className="mt-2 text-neutral-700">
        Signed in as {user.email}{" "}
        {isAdmin ? (
          <span className="ml-2 rounded bg-green-800 px-2 py-0.5 text-xs font-semibold text-white">
            Admin
          </span>
        ) : isStaff ? (
          <span className="ml-2 rounded bg-green-700 px-2 py-0.5 text-xs font-semibold text-white">
            Staff · Rural Hub Growth Coordinator
          </span>
        ) : canAddDirectory ? (
          <span className="ml-2 rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-900">
            Directory Contributor
          </span>
        ) : null}
      </p>

      {isStaff && <FencingJobsPanel list={await fencingJobs()} />}

      {/* Ali's Everyday Operations Console */}
      {(isStaff || canAddDirectory) && (
        <section className="mt-8 rounded-2xl border-2 border-green-700 bg-green-50/70 p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-green-900">
                Rural Hub Growth Coordinator (Ali) · Daily Operations Workspace
              </p>
              <h2 className="mt-1 text-xl font-bold text-neutral-900">
                Today&apos;s shift checklist, attributed activity &amp; work queue
              </h2>
              <p className="mt-1 text-sm text-neutral-700">
                Week 1 shift trial (<strong>16–25 well-handled items/shift</strong>):{" "}
                <strong>
                  {ALI_TRIAL_TARGETS.dailyHygieneRecordsRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyHygieneRecordsRange[1]} hygiene checks
                </strong>{" "}
                ·{" "}
                <strong>
                  {ALI_TRIAL_TARGETS.dailyVerifiedAdditionsRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyVerifiedAdditionsRange[1]} verified additions
                </strong>{" "}
                ·{" "}
                <strong>
                  {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[0]}–
                  {ALI_TRIAL_TARGETS.dailyQualityOutreachRange[1]} quality 1-to-1 outreach touches
                </strong>
                .
              </p>
              <p className="mt-1 text-xs text-neutral-600">
                {timeWindows.freshnessLabel}: <strong>{timeWindows.sydneyFormattedNow}</strong>{" "}
                (Australia/Sydney) ·{" "}
                <Link href="/dashboard" className="font-semibold text-green-800 underline">
                  ↻ Refresh
                </Link>
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <Link
                href="/dashboard/admin/hub-queue"
                className="rounded-lg bg-green-800 px-3.5 py-2 text-white hover:bg-green-900"
              >
                Open Full Hub Queue &amp; Readiness Matrix →
              </Link>
              <Link
                href="/dashboard/admin/daily-report"
                className="rounded-lg border border-green-800 bg-white px-3 py-2 text-green-900 hover:bg-green-100"
              >
                Daily SLA Report →
              </Link>
              <Link
                href="/dashboard/directory/add"
                className="rounded-lg border border-green-800 bg-white px-3 py-2 text-green-900 hover:bg-green-100"
              >
                + Add Directory Entry →
              </Link>
            </div>
          </div>

          {queryErrors.length > 0 && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900"
            >
              <strong>Query warning:</strong> {queryErrors.join(" · ")}
            </div>
          )}

          {/* Attributed Activity vs Whole-Site Activity */}
          {liveCoach && (
            <div className="mt-4 rounded-xl border border-green-300 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded bg-green-100 px-2 py-0.5 text-[11px] font-bold uppercase text-green-900">
                    Shift Status: {liveCoach.overallPaceStatus.replace(/_/g, " ")}
                  </span>
                  <p className="mt-1 text-sm font-bold text-neutral-900">
                    {liveCoach.headlineVerdict}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-600">{liveCoach.attributionNotice}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded bg-neutral-100 px-2.5 py-1 font-semibold">
                    Ali Verified Additions (Today / Week): {aliAdditionsToday} / {aliAdditionsThisWeek}{" "}
                    <span className="font-normal text-neutral-500">
                      (Whole-site week: {siteAdditionsThisWeek})
                    </span>
                  </span>
                  <span className="rounded bg-neutral-100 px-2.5 py-1 font-semibold">
                    Ali Outbound Touches (Today / Week): {aliOutreachToday} / {aliOutreachThisWeek}
                  </span>
                  <span className="rounded bg-neutral-100 px-2.5 py-1 font-semibold">
                    Owner Claims (`joined`): {siteClaimsThisWeek}
                  </span>
                  <span className="rounded bg-neutral-100 px-2.5 py-1 font-semibold">
                    Confirmed Live Jobs: {activeJobsCount}
                  </span>
                </div>
              </div>

              <div className="mt-3 border-t border-neutral-100 pt-3 text-xs">
                <p className="font-bold text-green-900">
                  Today&apos;s Priority Focus (Start Here):
                </p>
                <ul className="mt-1.5 space-y-1 text-neutral-800">
                  {liveCoach.nextThreeDirectivesForAli.map((d) => (
                    <li key={d}>• {d}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Daily 5-Block Checklist */}
          <div className="mt-5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-700">
              Every Shift: 5-Block Daily Schedule (6 Hours Core Work · 16–25 Items)
            </h3>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-5">
              {ALI_DAILY_SCHEDULE.map((block) => (
                <Link
                  key={block.blockNumber}
                  href={block.primaryRoute}
                  className="rounded-xl border border-green-200 bg-white p-3 text-xs transition hover:border-green-700 hover:shadow-sm"
                >
                  <p className="font-bold text-green-800">
                    Block {block.blockNumber} · {block.timeAllocation.split(" ")[0]}m
                  </p>
                  <p className="mt-1 font-semibold text-neutral-900">{block.title}</p>
                  <p className="mt-1 text-[11px] text-neutral-600">{block.completionStandard}</p>
                </Link>
              ))}
            </div>
          </div>

          {/* 5-Day Starter Tasks A01 - A06 */}
          <div className="mt-5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-700">
              Week 1 Capacity Trial Queue (`A01`–`A06`)
            </h3>
            <div className="mt-2 space-y-2.5">
              {ALI_STARTER_QUEUE.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs"
                >
                  <div className="max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-green-800 px-2 py-0.5 font-bold text-white">
                        {task.code}
                      </span>
                      <span className="font-semibold text-neutral-600">
                        {task.day} · {task.priority}
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                        {task.defaultStatus}
                      </span>
                      <span className="font-bold text-neutral-900">{task.title}</span>
                    </div>
                    <p className="mt-1 text-neutral-700">
                      <strong>Next action:</strong> {task.nextAction}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      <strong>Goal:</strong> {task.expectedResult}
                    </p>
                  </div>
                  <Link
                    href={task.workspaceHref}
                    className="shrink-0 rounded-lg border border-green-700 bg-green-50 px-3 py-1.5 font-semibold text-green-900 hover:bg-green-100"
                  >
                    Start {task.code} →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Link
          href="/dashboard/listings"
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Listings
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">My listings</h2>
          <p className="mt-2 text-sm text-neutral-700">
            View, edit, renew, or mark sold/matched.{" "}
            {count !== null && <span className="text-neutral-500">({count} total)</span>}
          </p>
        </Link>

        <Link
          href="/dashboard/messages"
          className="rounded-2xl border border-green-300 bg-green-50/70 p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">Inbox</p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">
            Messages &amp; enquiries received
          </h2>
          <p className="mt-2 text-sm text-neutral-700">
            Read quote requests, job enquiries, and buyer offers sent to your listings with 1-click
            call or email reply.
          </p>
        </Link>

        <Link
          href="/post/job?direction=available_for_work"
          className="rounded-2xl border border-green-300 bg-green-50/70 p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Work &amp; Skills Board
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">
            List your skills &amp; tickets
          </h2>
          <p className="mt-2 text-sm text-neutral-700">
            MC/HC truck licence, header/harvester, tractor + GPS, excavator, fencing, shearing or
            station work.
          </p>
        </Link>

        <Link
          href="/post/sale"
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Livestock, Harvest &amp; Gear
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">
            Sell or source stock, hay &amp; gear
          </h2>
          <p className="mt-2 text-sm text-neutral-700">
            Cattle, sheep, lucerne &amp; cereal hay, grain, machinery or fencing steel. Zero
            commission.
          </p>
        </Link>

        <Link
          href="/post"
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Post Hub
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">
            Post a job, service or freight run
          </h2>
          <p className="mt-2 text-sm text-neutral-700">
            Hiring workers, offering contracting services, or moving freight &amp; backloads. Free.
          </p>
        </Link>

        <Link
          href={`/profile/${user.id}`}
          className="rounded-2xl border border-green-300 bg-green-50/70 p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Reputation &amp; Reviews
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">
            My trust profile &amp; reviews
          </h2>
          <p className="mt-2 text-sm text-neutral-700">
            See how farmers, buyers, and contractors view your public profile, verification badges,
            and community vouches.
          </p>
        </Link>

        <Link
          href="/dashboard/settings"
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-green-700 hover:shadow-md"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
            Settings &amp; Verification
          </p>
          <h2 className="mt-1 text-lg font-bold text-neutral-900">Edit ABN, badges &amp; bio</h2>
          <p className="mt-2 text-sm text-neutral-700">
            Add your ABN, trading/property name, insurances, and bio. Account age:{" "}
            {ageDays > 0
              ? `${ageDays} day${ageDays === 1 ? "" : "s"}`
              : `${ageHours} hour${ageHours === 1 ? "" : "s"}`}
            .
          </p>
        </Link>

        {canAddDirectory && (
          <Link
            href="/dashboard/directory/add"
            className="rounded-2xl border border-green-200 bg-green-50 p-5 shadow-sm transition hover:border-green-600 hover:shadow-md sm:col-span-2"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-green-800">
              Directory
            </p>
            <h2 className="mt-1 text-lg font-bold text-neutral-900">Add a directory entry</h2>
            <p className="mt-2 text-sm text-neutral-700">
              Found a business online that isn&apos;t yours? Add it here, not through &quot;Post a
              listing&quot;. It goes in as not confirmed yet, says where you found it, and the owner can
              claim it.
            </p>
          </Link>
        )}

        {isStaff && (
          <Link
            href="/dashboard/admin/demand"
            className="rounded-2xl border border-green-300 bg-green-50 p-5 shadow-sm transition hover:border-green-700 hover:shadow-md sm:col-span-2"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-green-900">
              Forecasting &amp; Market Intelligence
            </p>
            <h2 className="mt-1 text-lg font-bold text-neutral-900">
              Demand, crops, livestock &amp; work board intelligence
            </h2>
            <p className="mt-2 text-sm text-neutral-700">
              Regional &amp; monthly forecasting across crops/hay/livestock sold volume and prices,
              available workers vs jobs hiring, ticket pool, and service enquiries.
            </p>
          </Link>
        )}

        {isStaff && (
          <Link
            href="/dashboard/admin/contractor-outreach"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm transition hover:border-amber-400 hover:shadow-md sm:col-span-2"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              Staff &amp; Outreach
            </p>
            <h2 className="mt-1 text-lg font-bold text-neutral-900">
              Contractor outreach &amp; Daryl handoff
            </h2>
            <p className="mt-2 text-sm text-neutral-700">
              Directory claim invitations across all rural categories, task state tracking, and
              1-click product handoff to Daryl.
            </p>
          </Link>
        )}

        {isStaff && (
          <Link
            href="/dashboard/admin/flags"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm transition hover:border-amber-400 hover:shadow-md sm:col-span-2"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              {isAdmin ? "Admin & Verification" : "Staff Verification Queue"}
            </p>
            <h2 className="mt-1 text-lg font-bold text-neutral-900">
              Verification &amp; flag queue
            </h2>
            <p className="mt-2 text-sm text-neutral-700">
              Approve new user listings in the Pending Verification Queue, review flags, claims
              (Admin), and analytics.
            </p>
          </Link>
        )}
      </div>

      <form action={signOut} className="mt-10">
        <button
          type="submit"
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-neutral-50"
        >
          Sign out
        </button>
      </form>

      <p className="mt-6 text-xs text-neutral-500">
        <Link href="/" className="underline">
          ← Back to home
        </Link>
      </p>
    </div>
  );
}
