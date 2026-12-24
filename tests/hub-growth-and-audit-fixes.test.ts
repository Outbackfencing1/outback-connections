import { describe, expect, it } from "vitest";
import {
  buildDirectoryRecord,
  classifyRuralHubCandidate,
  deduplicateDirectoryListings,
  isVerifiedPublicSourceUrl,
} from "@/lib/directory-records";
import { isExcludedMetroPostcode } from "@/lib/rural-postcodes";
import {
  DARYL_HANDOFF_STATES,
  HUB_TASK_STATES,
  OUTREACH_TEMPLATES,
  formatSalesMetaNote,
  mergeDurableOutreachMeta,
  outreachStatusToSalesStage,
  parseSalesMetaFromNote,
} from "@/lib/outreach-statuses";
import {
  OUTBACK_CLIPGUN_BUNDLES,
  OUTBACK_FENCING_AND_ACCESSORY_PRODUCTS,
  buildDarylHandoffSummary,
} from "@/lib/outback-products";
import {
  ALI_DAILY_SCHEDULE,
  ALI_FALLBACK_LADDER,
  ALI_STARTER_QUEUE,
  ALI_TRIAL_TARGETS,
  CENTRAL_WEST_TOWNS,
  FIVE_YEAR_HYPERGROWTH_ROADMAP,
  HUB_SOURCE_REGISTER,
  NATIONAL_CONQUEST_WAVES,
  classifyAndDeduplicateOutreachEvents,
  classifyListingCreationAttribution,
  classifySingleOutreachEvent,
  computeSydneyTimeWindows,
  evaluateAliPerformanceAndFeedback,
  evaluateCategoryTownReadiness,
  evaluateTownCategoryReadiness,
} from "@/lib/hub-growth-queue";
import {
  evaluateJobListingEligibility,
  isEligiblePublishedJobListing,
} from "@/lib/work-board";
import {
  filterValidInsuranceBadges,
  formatExperienceYearsLabel,
  isBusinessOwnerClaimed,
  profileCardAvailabilityBadge,
  resolvePublicContactVisibility,
} from "@/lib/trust";
import {
  buildDailyOperatorReport,
  formatDailyReportPlainText,
} from "@/lib/daily-report";
import { parseTradeClick, tradeOfferDestination } from "@/lib/trade-offer";
import { consolidateAndEvaluateCandidates } from "../scraper/dedupe-and-match";
import { buildPrivacySafeImportPayload } from "../scraper/export";
import { normaliseAustralianPhone } from "../scraper/normalise";

const meta = {
  enteredBy: "ali-coordinator",
  enteredVia: "hub_test",
  enteredAt: "2026-10-21T00:00:00.000Z",
};

describe("Audit Fixes & Rural Hub Growth Coordinator Operating System", () => {
  it("1. Actor attribution: bulk imports, other staff, and self-service claimants are never counted as Ali's personal output", () => {
    const aliIds = new Set(["ali-uid-1"]);
    const staffIds = new Set(["ali-uid-1", "josh-uid-1"]);

    const bulkRow = classifyListingCreationAttribution(
      {
        id: "r1",
        created_at: "2026-10-21T01:00:00Z",
        data_source: "scraped",
        source_url: "https://example.com.au",
      },
      aliIds,
      staffIds
    );
    expect(bulkRow.actorBucket).toBe("bulk_import_or_seed");

    const joshRow = classifyListingCreationAttribution(
      {
        id: "r2",
        created_at: "2026-10-21T01:00:00Z",
        user_id: "josh-uid-1",
        data_source: "scraped",
        source_url: "https://example.com.au",
        metadata: { added_by_staff_id: "josh-uid-1", added_via: "directory_add" },
      },
      aliIds,
      staffIds
    );
    expect(joshRow.actorBucket).toBe("other_staff");

    const ownerRow = classifyListingCreationAttribution(
      {
        id: "r3",
        created_at: "2026-10-21T01:00:00Z",
        user_id: "farmer-uid-9",
        data_source: "first_party",
        business: { claim_status: "approved", claimed_by: "farmer-uid-9" },
      },
      aliIds,
      staffIds
    );
    expect(ownerRow.actorBucket).toBe("customer_self_service");

    const aliRow = classifyListingCreationAttribution(
      {
        id: "r4",
        created_at: "2026-10-21T01:00:00Z",
        data_source: "scraped",
        source_url: "https://cwdieselrepairs.com.au",
        metadata: { added_by_staff_id: "ali-uid-1", added_via: "directory_add" },
      },
      aliIds,
      staffIds
    );
    expect(aliRow.actorBucket).toBe("ali");
    expect(aliRow.isVerifiedAddition).toBe(true);
  });

  it("2. Event classification: 'joined' / profile-claim events are counted as claims/outcomes, never outbound invitations", () => {
    expect(
      classifySingleOutreachEvent({
        id: "ev-claim",
        business_id: "biz-1",
        action: "joined",
        outreach_status: "joined",
        created_at: "2026-10-21T02:00:00Z",
      })
    ).toBe("profile_claimed");

    expect(outreachStatusToSalesStage("joined")).toBe("Profile claimed");
    expect(outreachStatusToSalesStage("joined")).not.toBe("Won");

    const summary = classifyAndDeduplicateOutreachEvents(
      [
        {
          id: "ev-1",
          business_id: "biz-1",
          action: "joined",
          outreach_status: "joined",
          created_by: "owner-uid-1",
          created_at: "2026-10-21T02:00:00Z",
        },
      ],
      new Set(["ali-uid-1"]),
      new Set(["ali-uid-1"])
    );
    expect(summary.byAli.outboundTouchesTotal).toBe(0);
    expect(summary.siteWide.outboundTouchesTotal).toBe(0);
    expect(summary.siteWide.profilesClaimed).toBe(1);
    expect(summary.bySelfServiceOrOwner.profilesClaimed).toBe(1);
  });

  it("3. Outreach deduplication: repeated clicks or retries on the same business within 15 minutes do not inflate Ali's outbound touch count", () => {
    const summary = classifyAndDeduplicateOutreachEvents(
      [
        {
          id: "ev-a",
          business_id: "biz-orange-1",
          action: "emailed",
          outreach_status: "invite_sent",
          created_by: "ali-uid-1",
          created_at: "2026-10-21T03:00:00.000Z",
        },
        {
          id: "ev-b-retry",
          business_id: "biz-orange-1",
          action: "emailed",
          outreach_status: "invite_sent",
          created_by: "ali-uid-1",
          created_at: "2026-10-21T03:04:00.000Z", // 4 mins later -> suppressed
        },
        {
          id: "ev-c-different-biz",
          business_id: "biz-bathurst-2",
          action: "called",
          outreach_status: "attempted",
          created_by: "ali-uid-1",
          created_at: "2026-10-21T03:05:00.000Z",
        },
      ],
      new Set(["ali-uid-1"]),
      new Set(["ali-uid-1"]),
      15
    );

    expect(summary.duplicatesSuppressedCount).toBe(1);
    expect(summary.byAli.invitationsSent).toBe(1);
    expect(summary.byAli.callsAttempted).toBe(1);
    expect(summary.byAli.outboundTouchesTotal).toBe(2);
  });

  it("3b. Separate contacts within 15 minutes each count; marking 'invite sent' beside one does not", () => {
    const summarise = (
      rows: Array<{ action: string; note?: string; outreach_status?: string }>
    ) =>
      classifyAndDeduplicateOutreachEvents(
        rows.map((r, i) => ({
          id: `ev-${i}`,
          business_id: "biz-orange-1",
          outreach_status: "invite_sent",
          created_by: "ali-uid-1",
          created_at: `2026-10-21T03:0${i}:00.000Z`,
          ...r,
        })),
        new Set(["ali-uid-1"]),
        new Set(["ali-uid-1"])
      ).byAli;

    expect(summarise([{ action: "emailed" }, { action: "sms" }]).invitationsSent).toBe(2);
    expect(
      summarise([
        { action: "called", note: "No answer", outreach_status: "attempted" },
        { action: "called", note: "No answer on the mobile", outreach_status: "attempted" },
        { action: "called", note: "No answer on the mobile", outreach_status: "attempted" },
      ]).callsAttempted
    ).toBe(2);
    expect(summarise([{ action: "emailed" }, { action: "status_changed" }]).invitationsSent).toBe(1);
    expect(
      summarise([{ action: "status_changed" }, { action: "emailed" }, { action: "sms" }])
        .invitationsSent
    ).toBe(2);
  });

  it("4. Time windowing: 'Today' and 'This week' use Australia/Sydney calendar boundaries rather than rolling UTC windows", () => {
    // 2026-10-21 10:30 AEDT (UTC+11) = 2026-10-20T23:30:00.000Z (Wednesday in Sydney, Tuesday in UTC!)
    const wedMorningSydney = new Date("2026-10-20T23:30:00.000Z");
    const win = computeSydneyTimeWindows(wedMorningSydney);

    expect(win.sydneyDateString).toBe("2026-10-21");
    // 00:00 Sydney on 21 Oct 2026 (AEDT, UTC+11) = 2026-10-20T13:00:00.000Z
    expect(win.todayStartIso).toBe("2026-10-20T13:00:00.000Z");
    // Monday 19 Oct 2026 00:00 Sydney (AEDT, UTC+11) = 2026-10-18T13:00:00.000Z
    expect(win.weekStartIso).toBe("2026-10-18T13:00:00.000Z");
    expect(win.freshnessLabel).toBe("Updated when this page loads");
  });

  it("starts the Sydney day at local midnight on both daylight-saving Sundays", () => {
    // 4 Oct 2026: midnight is still UTC+10, the clocks go forward at 2 am.
    const spring = computeSydneyTimeWindows(new Date("2026-10-04T03:00:00Z"));
    expect(spring.sydneyDateString).toBe("2026-10-04");
    expect(spring.todayStartIso).toBe("2026-10-03T14:00:00.000Z");
    // 5 Apr 2026: midnight is still UTC+11, the clocks go back at 3 am.
    const autumn = computeSydneyTimeWindows(new Date("2026-04-05T03:00:00Z"));
    expect(autumn.sydneyDateString).toBe("2026-04-05");
    expect(autumn.todayStartIso).toBe("2026-04-04T13:00:00.000Z");
  });

  it("5. Town readiness: plentiful Orange (2800) listings never satisfy Bathurst (2795) readiness", () => {
    const orangeListings = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `ora-${n}`,
      slug: `orange-fencer-${n}`,
      title: `Orange Fencer ${n}`,
      postcode: "2800",
      source_url: `https://orangefencer${n}.com.au`,
      last_verified_at: "2026-10-20T00:00:00Z",
    }));

    const bathurstEval = evaluateTownCategoryReadiness({
      town: "Bathurst",
      postcode: "2795",
      categorySlug: "fencing-contractor",
      categoryLabel: "Fencing Contractors",
      minimumRequired: 4,
      listings: orangeListings,
      now: new Date("2026-10-21T00:00:00Z"),
    });

    expect(bathurstEval.distinctVerifiedBusinessCount).toBe(0);
    expect(bathurstEval.readyToPromote).toBe(false);
    expect(bathurstEval.checks[0].status).toBe("failed");
  });

  it("6. Source URL gate: null, empty, malformed, and search-result source_url values fail unless the business has an approved owner claim", () => {
    expect(isVerifiedPublicSourceUrl(null)).toBe(false);
    expect(isVerifiedPublicSourceUrl("")).toBe(false);
    expect(isVerifiedPublicSourceUrl("not-a-url")).toBe(false);
    expect(isVerifiedPublicSourceUrl("https://www.google.com/search?q=fencer")).toBe(false);
    expect(isVerifiedPublicSourceUrl("https://strathavenrural.com.au")).toBe(true);

    const nullSourceUnclaimedEval = evaluateTownCategoryReadiness({
      town: "Parkes",
      postcode: "2870",
      categorySlug: "fencing-contractor",
      categoryLabel: "Fencing Contractors",
      minimumRequired: 3,
      listings: [
        {
          id: "p1",
          slug: "parkes-1",
          title: "Parkes Fencer 1",
          postcode: "2870",
          source_url: null, // null source_url on unclaimed listing MUST fail
          data_source: "scraped",
        },
        {
          id: "p2",
          slug: "parkes-2",
          title: "Parkes Fencer 2",
          postcode: "2870",
          source_url: "https://parkesfencer2.com.au",
          data_source: "scraped",
        },
        {
          id: "p3",
          slug: "parkes-3",
          title: "Parkes Fencer 3",
          postcode: "2870",
          source_url: null,
          data_source: "claimed",
          business: { claim_status: "approved", claimed_by: "owner-3" }, // owner claim satisfies provenance
        },
      ],
      now: new Date("2026-10-21T00:00:00Z"),
    });

    const provenanceCheck = nullSourceUnclaimedEval.checks.find(
      (c) => c.key === "source_or_claim_provenance"
    )!;
    expect(provenanceCheck.status).toBe("failed");
    expect(nullSourceUnclaimedEval.missingOrInvalidSourceCount).toBe(1);
    expect(nullSourceUnclaimedEval.ownerConfirmedCount).toBe(1);
    expect(nullSourceUnclaimedEval.publicSourceCheckedCount).toBe(1);
  });

  it("counts a renewal check as fresh only when staff found the business trading", () => {
    const freshness = (metadata: Record<string, unknown>, claimed_at: string | null = null) =>
      evaluateTownCategoryReadiness({
        town: "Forbes",
        postcode: "2871",
        categorySlug: "fencing-contractor",
        categoryLabel: "Fencing Contractors",
        minimumRequired: 1,
        listings: [
          {
            id: "f1",
            slug: "forbes-1",
            title: "Forbes Fencer 1",
            postcode: "2871",
            source_url: "https://forbesfencer1.com.au",
            claimed_at,
            metadata,
          },
        ],
        now: new Date("2026-12-24T00:00:00Z"),
      }).checks.find((c) => c.key === "freshness_60_days")!.status;

    const today = "2026-12-23T22:00:00Z";
    const old = "2026-06-01T00:00:00Z";
    expect(freshness({ last_check_result: "trading", last_checked_at: today })).toBe("passed");
    expect(freshness({ last_check_result: "not_found", last_checked_at: today })).toBe("not_checked");
    expect(freshness({ last_check_result: "trading", last_checked_at: old })).toBe("failed");
    // An old claim date does not hide today's check.
    expect(freshness({ last_check_result: "trading", last_checked_at: today }, old)).toBe("passed");
  });

  it("7. Freshness and QA gates: missing freshness timestamps and missing QA check records produce 'not_checked', never 'passed'", () => {
    const cellEval = evaluateTownCategoryReadiness({
      town: "Forbes",
      postcode: "2871",
      categorySlug: "fencing-contractor",
      categoryLabel: "Fencing Contractors",
      minimumRequired: 3,
      listings: [
        {
          id: "f1",
          slug: "forbes-1",
          title: "Forbes Fencing Alpha",
          postcode: "2871",
          source_url: "https://forbesalpha.com.au",
        },
        {
          id: "f2",
          slug: "forbes-2",
          title: "Forbes Fencing Beta",
          postcode: "2871",
          source_url: "https://forbesbeta.com.au",
        },
        {
          id: "f3",
          slug: "forbes-3",
          title: "Forbes Fencing Gamma",
          postcode: "2871",
          source_url: "https://forbesgamma.com.au",
        },
      ],
      qaRecord: null,
      now: new Date("2026-10-21T00:00:00Z"),
    });

    const freshness = cellEval.checks.find((c) => c.key === "freshness_60_days")!;
    const qa = cellEval.checks.find((c) => c.key === "mobile_and_enquiry_qa")!;
    expect(freshness.status).toBe("not_checked");
    expect(qa.status).toBe("not_checked");
    expect(cellEval.readyToPromote).toBe(false);
    expect(cellEval.overallStatus).toBe("not_checked");
  });

  it("8. Duplicate handling: duplicate listings (Strathaven, R&L Harvey, Sunset Fencing, Terry Richey, Timberwood) do not inflate coverage or readiness counts", () => {
    const rawRows = [
      {
        id: "strath-1",
        slug: "strathaven-rural-contracting-bathurst-nsw-2795",
        title: "Strathaven Rural Contracting",
        postcode: "2795",
        state: "NSW",
        source_url: "https://strathaven.com.au",
        created_at: "2026-10-18T00:00:00Z",
      },
      {
        id: "strath-2",
        slug: "strathaven-rural-contracting-bathurst-nsw-2795-mgyi2b",
        title: "Strathaven Rural Contracting",
        postcode: "2795",
        state: "NSW",
        source_url: "https://www.google.com/search?q=Strathaven",
        created_at: "2026-10-15T00:00:00Z",
      },
      {
        id: "harvey-1",
        slug: "r-l-harvey-earthmoving-rural-fencing-oberon-nsw-2787",
        title: "R & L Harvey Earthmoving & Rural Fencing",
        postcode: "2787",
        state: "NSW",
        source_url: "https://rlharvey.com.au",
      },
      {
        id: "harvey-2",
        slug: "r-and-l-harvey-earthmoving-and-rural-fencing-oberon-nsw-2787-dup",
        title: "R and L Harvey Earthmoving and Rural Fencing Pty Ltd",
        postcode: "2787",
        state: "NSW",
        source_url: null,
      },
    ];

    const dedup = deduplicateDirectoryListings(rawRows);
    expect(dedup.rawListingCount).toBe(4);
    expect(dedup.distinctBusinessCount).toBe(2);
    expect(dedup.duplicateGroups).toHaveLength(2);
    // Prefers the row with a verified official website over the synthetic google search row
    expect(dedup.uniqueListings[0].slug).toBe(
      "strathaven-rural-contracting-bathurst-nsw-2795"
    );

    const readiness = evaluateTownCategoryReadiness({
      town: "Bathurst",
      postcode: "2795",
      categorySlug: "fencing-contractor",
      categoryLabel: "Fencing Contractors",
      minimumRequired: 2,
      listings: rawRows.slice(0, 2),
      now: new Date("2026-10-21T00:00:00Z"),
    });
    expect(readiness.rawListingCount).toBe(2);
    expect(readiness.duplicateListingsExcluded).toBe(1);
    expect(readiness.distinctVerifiedBusinessCount).toBe(1);
    expect(readiness.checks[0].status).toBe("failed");
  });

  it("9. Job eligibility: unconfirmed employer directory records (Martelli Orchards, Hillside Harvest, Paraway Pastoral Co., DNW Livestock Services) are excluded from active job cards & counts", () => {
    const martelli = evaluateJobListingEligibility({
      id: "job-martelli",
      slug: "martelli-orchards-orange-nsw-2800",
      title: "Martelli Orchards",
      description:
        "Martelli Orchards operates as a local rural employer servicing Orange NSW. Request a direct quote or claim this business profile.",
      kind: "job",
      status: "active",
      data_source: "scraped",
      source_platform: "google_maps",
      source_url: "https://martelliorchards.com.au",
      category: { slug: "harvest-and-pickers", pillar: "jobs" },
      business: { claim_status: "unclaimed" },
      metadata: { directory_entry: true },
    });
    expect(martelli.eligibleAsVacancyOrWorkerPost).toBe(false);
    expect(martelli.classification).toBe("unconfirmed_scraped_employer_profile");

    const dnw = evaluateJobListingEligibility({
      id: "job-dnw",
      slug: "dnw-livestock-services-dubbo-nsw-2830",
      title: "DNW Livestock Services",
      description: "Livestock handling and contracting services.",
      kind: "job",
      status: "active",
      data_source: "scraped",
      source_platform: "google_maps",
      source_url: "https://dnwlivestock.com.au",
      category: { slug: "livestock-handling", pillar: "services" }, // category pillar mismatch
      business: { claim_status: "unclaimed" },
      metadata: { directory_entry: true },
    });
    expect(dnw.eligibleAsVacancyOrWorkerPost).toBe(false);
    expect(dnw.classification).toBe("category_pillar_mismatch");

    // Genuine employer-posted vacancy IS eligible
    const genuineJob = isEligiblePublishedJobListing({
      id: "job-real-1",
      slug: "senior-station-hand-dubbo-2830",
      title: "Senior Station Hand & Fencer — Immediate Start",
      description:
        "Full-time station hand needed on 4,000ha cattle/sheep property near Dubbo. 3BR cottage included.",
      kind: "job",
      status: "active",
      data_source: "first_party",
      user_id: "employer-uid-1",
      category: { slug: "station-hand", pillar: "jobs" },
      job_details: {
        direction: "hiring",
        work_type: "full_time",
        pay_type: "hourly",
        pay_amount: 38,
      },
    });
    expect(genuineJob).toBe(true);
  });

  it("10 & 11. Trust and contact privacy: unclaimed scraped listings/profiles hide unconfirmed phone/email, never show 'Available now', and never imply owner verification from ABN matching alone", () => {
    const scrapedUnclaimedContact = resolvePublicContactVisibility({
      claimStatus: "unclaimed",
      dataSource: "scraped",
      userId: null,
      claimedBy: null,
      contactPhone: "0400 111 222",
      contactEmail: "secret@contractor.com.au",
    });
    expect(scrapedUnclaimedContact.isOwnerConfirmed).toBe(false);
    expect(scrapedUnclaimedContact.publicPhone).toBeNull();
    expect(scrapedUnclaimedContact.publicEmail).toBeNull();

    // ABN match alone does NOT make a business owner-claimed
    expect(
      isBusinessOwnerClaimed({
        claimStatus: "unclaimed",
        dataSource: "scraped",
        userId: null,
        claimedBy: null,
      })
    ).toBe(false);

    // Unclaimed profile card never shows "Available now"
    const unclaimedBadge = profileCardAvailabilityBadge({
      availabilityStatus: "available_now",
      availabilityUpdatedAt: new Date().toISOString(),
      isClaimedBusiness: false,
      claimStatus: "unclaimed",
    });
    expect(unclaimedBadge.shortLabel).toBe("Public directory listing");
    expect(unclaimedBadge.shortLabel).not.toContain("Available now");
  });

  it("12. Insurance badges & experience wording: 'product_warranty' never renders under insurance badges, and Outback Fencing experience wording is clarified", () => {
    const badges = filterValidInsuranceBadges([
      "public_liability",
      "product_warranty",
      "workers_comp",
    ]);
    expect(badges).toEqual(["public_liability", "workers_comp"]);
    expect(badges).not.toContain("product_warranty");

    expect(
      formatExperienceYearsLabel({
        yearsInDistrict: 10,
        name: "Outback Fencing & Steel Supplies",
        abn: "94 678 791 736",
      })
    ).toBe("10+ yrs team rural experience (company reg. 2024)");
  });

  it("13. Target consistency: exported daily and weekly trial targets match the documented 6-hour time budget (16-25 items/shift)", () => {
    expect(ALI_TRIAL_TARGETS.dailyHygieneRecordsRange).toEqual([5, 8]);
    expect(ALI_TRIAL_TARGETS.dailyVerifiedAdditionsRange).toEqual([5, 8]);
    expect(ALI_TRIAL_TARGETS.dailyGenuineJobsRange).toEqual([1, 2]);
    expect(ALI_TRIAL_TARGETS.dailyQualityOutreachRange).toEqual([6, 10]);
    expect(ALI_TRIAL_TARGETS.dailyTotalWellHandledItemsRange).toEqual([16, 25]);
    expect(ALI_DAILY_SCHEDULE).toHaveLength(5);
    expect(NATIONAL_CONQUEST_WAVES).toHaveLength(6);
    expect(FIVE_YEAR_HYPERGROWTH_ROADMAP).toHaveLength(5);

    const checkIn = evaluateAliPerformanceAndFeedback({
      aliListingsAddedToday: 0,
      aliListingsAddedThisWeek: 0,
      aliOutreachTouchesToday: 0,
      aliOutreachTouchesThisWeek: 0,
      aliAttributedAccountFound: true,
      listingsAddedLast24h: 0,
      listingsAddedLast7d: 12,
      nonFencingAddedLast7d: 8,
      outreachEventsLast24h: 0,
      outreachEventsLast7d: 1,
      siteSelfServiceClaimsLast7d: 1,
      activeJobsCount: 0,
      quarantinedScrapedJobRecordsCount: 4,
      unansweredEnquiriesOver24h: 0,
      pendingClaimsCount: 0,
      centralWestFencingCount: 45,
      totalNonFencingServiceCount: 80,
      totalFreightCount: 13,
    });
    expect(checkIn.overallPaceStatus).toBe("NEEDS_DAILY_CHECKIN");
    expect(checkIn.attributionNotice).toContain(
      "not proof that zero work occurred outside the system"
    );
    expect(checkIn.copyPasteFeedbackForJoshToSendAli).toContain("16–25 well-handled items");
  });

  it("14. Query failure handling & core directory helpers: simulated query failures surface an error state rather than rendering 0 as a clean result", () => {
    const report = buildDailyOperatorReport({
      now: new Date("2026-10-21T08:00:00Z"),
      enquiries: [],
      pendingClaims: [],
      profiles: [],
      queryErrors: ["listing_enquiries: connection reset"],
      enquiriesLimit: 50,
      page: 1,
    });
    expect(report.queryStatus.hasErrors).toBe(true);
    const text = formatDailyReportPlainText(report);
    expect(text).toContain("DATA READ INCOMPLETE / ERROR");
    expect(text).toContain("listing_enquiries: connection reset");

    // Verify metro office vs rural service area & product hierarchy remain intact
    const mechanic = classifyRuralHubCandidate({
      name: "Central West Mobile Diesel & Ag Repairs",
      vertical: "service",
      categorySlug: "mobile-diesel-mechanic",
      postcode: "2800",
      state: "NSW",
      sourceUrl: "https://cwdieselrepairs.com.au",
      platform: "official_website",
    });
    expect(mechanic.hubBelongs).toBe(true);
    expect(mechanic.productOpportunity).toBe("none");

    const dirRec = buildDirectoryRecord(
      {
        name: "Hawkesbury & Tablelands Farm Fencing",
        vertical: "service",
        category_slug: "fencing-contractor",
        postcode: "2750",
        suburb: "Penrith",
        state: "NSW",
        service_postcode: "2795",
        service_suburb: "Bathurst",
        platform: "official_website",
        source_url: "https://hawkesburyfarmfencing.com.au",
        phone: "0412 345 678",
      },
      meta
    );
    expect(dirRec.ok).toBe(true);

    expect( isExcludedMetroPostcode("2000", "VIC") ).toBe(true);
    expect(OUTBACK_CLIPGUN_BUNDLES[0].priceAudIncGstDisplay).toBe("$1,699");
    expect(
      OUTBACK_CLIPGUN_BUNDLES[OUTBACK_CLIPGUN_BUNDLES.length - 1].priceAudIncGstDisplay
    ).toBe("$1,499");
    expect(OUTREACH_TEMPLATES[0].id).toBe("directory_only");
    expect(HUB_TASK_STATES).toContain("Ready");
    expect(DARYL_HANDOFF_STATES[1].value).toBe("handed_to_daryl");
    expect(buildDarylHandoffSummary({
      customerName: "Mick",
      businessName: "Taylor Rural",
      suburbOrTown: "Forbes",
      state: "NSW",
      postcode: "2871",
      phone: "0428 000 111",
      email: "mick@taylorrural.com.au",
      productOrJobNotes: "Fixed Knot 16/180/15",
      sourceListingSlugOrPage: "/services/listing/taylor",
      handedBy: "Ali",
    })).toContain("Forbes NSW 2871");
    expect(ALI_STARTER_QUEUE).toHaveLength(6);
    expect(ALI_FALLBACK_LADDER.length).toBeGreaterThanOrEqual(4);
    expect(CENTRAL_WEST_TOWNS).toHaveLength(7);
    expect(HUB_SOURCE_REGISTER.some((s) => s.status === "prohibited")).toBe(true);
    expect(
      evaluateCategoryTownReadiness({
        categorySlug: "fencing-contractor",
        regionLabel: "Bathurst 2795",
        activeVerifiedListingsCount: 4,
        allHaveVerifiedSourceOrClaim: true,
        allRefreshedWithin60Days: "not_checked",
        mobileAndEnquiryFlowChecked: "not_checked",
      }).readyToPromote
    ).toBe(false);
    expect(parseTradeClick(new URLSearchParams("to=store&from=header")).placement).toBe(
      "header"
    );
    expect(tradeOfferDestination("store", "header")).toContain("utm_content=header");
  });

  it("15. Scraper D & S Morgan protection and privacy-safe import payload", async () => {
    const phone = normaliseAustralianPhone("0418 555 999")!;
    const dsMorganSighting = {
      sighting_id: "rotech:dsmorgan",
      source_id: "rotech_rural",
      source_name: "Rotech Rural Fencing Contractors",
      source_url: "https://rotechrural.com.au/fencing-contractors/",
      retrieved_at: "2026-10-20T00:00:00.000Z",
      business_name: "D & S Morgan",
      published_aliases: [],
      contact_names: ["Dave Morgan"],
      phones: [phone],
      public_email: "dave@dsmorgan.com.au",
      had_protected_email_placeholder: false,
      website_url: null,
      social_links: [],
      raw_base_locality: "Enfield",
      raw_base_state: "VIC",
      raw_base_postcode: "3352",
      base_location_established: true,
      published_service_areas: ["Enfield, VIC"],
      explicit_fencing_services: ["Rural fencing"],
      published_abn: null,
      evidence_references: [
        {
          source_name: "Rotech Rural",
          source_url: "https://rotechrural.com.au/fencing-contractors/",
          retrieved_at: "2026-10-20T00:00:00.000Z",
          excerpt: "D & S Morgan — Rural fencing in Enfield, VIC.",
          supports: "rural_relevance" as const,
        },
      ],
      website_check_notes: [],
      website_broken_or_parked: false,
    };

    const evalAnon = await consolidateAndEvaluateCandidates([dsMorganSighting], [], {
      useGeminiIfAvailable: false,
      dbCompleteness: "incomplete_anon",
    });
    expect(evalAnon.candidates[0].record_disposition).toBe("review");

    const cleanSighting = {
      ...dsMorganSighting,
      sighting_id: "rotech:clean",
      business_name: "Molong High Tensile Rural Fencing",
      raw_base_locality: "Molong",
      raw_base_state: "NSW",
      raw_base_postcode: "2866",
      published_service_areas: ["Molong, NSW"],
    };
    const cleanEval = await consolidateAndEvaluateCandidates([cleanSighting], [], {
      useGeminiIfAvailable: false,
      dbCompleteness: "complete_service_role",
    });
    const importRecords = buildPrivacySafeImportPayload(cleanEval.candidates);
    expect("phone" in importRecords[0]).toBe(false);
    expect("email" in importRecords[0]).toBe(false);
    expect(
      parseSalesMetaFromNote(
        mergeDurableOutreachMeta(
          formatSalesMetaNote({
            stage: "Contacted",
            taskState: "In progress",
            consent: "prospective_1to1",
            darylHandoff: "handed_to_daryl",
            note: "Initial",
          }),
          { note: "Updated" },
          "contacted"
        ),
        "contacted"
      ).darylHandoff
    ).toBe("handed_to_daryl");
  });
});
