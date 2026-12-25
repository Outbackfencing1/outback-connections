// lib/hub-growth-queue.ts
// Ali's Rural Hub Growth Coordinator Operating Queue, Everyday 6-Question Workspace,
// Actor-Attributed Activity Classification, Sydney Time Windows, Evidence-Based
// Town × Category Readiness Gates, and Optional 5-Year Strategy Drawer data.

import {
  deduplicateDirectoryListings,
  isVerifiedPublicSourceUrl,
} from "./directory-records";
import { parseSalesMetaFromNote, type HubTaskState } from "./outreach-statuses";
import { isBusinessOwnerClaimed } from "./trust";

export interface SourceRegisterEntry {
  id: string;
  sourceName: string;
  domainOrScope: string;
  contentTypes: ("service" | "freight" | "job" | "community" | "verification")[];
  allowedMethod:
    | "bounded_adapter"
    | "manual_official_website"
    | "direct_owner_or_employer_permission"
    | "api_or_lookup_verification"
    | "prohibited_bulk_scrape";
  reuseAndRobotsBasis: string;
  rateLimitAndVolumeRule: string;
  status: "approved" | "review_required" | "prohibited";
}

export const HUB_SOURCE_REGISTER: readonly SourceRegisterEntry[] = [
  {
    id: "official-business-websites",
    sourceName: "Individual Business Official Websites & Public Contact Pages",
    domainOrScope: "*.com.au / *.net.au (first-party contractor, carrier & supplier sites)",
    contentTypes: ["service", "freight", "job"],
    allowedMethod: "manual_official_website",
    reuseAndRobotsBasis:
      "First-party published business facts. Store exact URL in source_url; keep discovered phone/email private until claimed.",
    rateLimitAndVolumeRule: "Manual verification or bounded 1 req / 2s with cache.",
    status: "approved",
  },
  {
    id: "westonfence-installers",
    sourceName: "Westonfence Accredited Installers Directory",
    domainOrScope: "westonfence.com.au/accredited-installers/",
    contentTypes: ["service"],
    allowedMethod: "bounded_adapter",
    reuseAndRobotsBasis:
      "Public manufacturer installer locator; robots.txt allows path. Must cross-check official website and never overwrite claimed/deleted rows.",
    rateLimitAndVolumeRule: "Bounded pilot adapter (cached HTML; max 1 run/week).",
    status: "approved",
  },
  {
    id: "rotech-rural-contractors",
    sourceName: "Rotech Rural Fencing Contractors Directory",
    domainOrScope: "rotechrural.com.au/fencing-contractors/",
    contentTypes: ["service"],
    allowedMethod: "bounded_adapter",
    reuseAndRobotsBasis:
      "Public manufacturer contractor referral page; robots.txt allows path. Requires rural locality validation before seeding.",
    rateLimitAndVolumeRule: "Bounded pilot adapter (cached HTML; max 1 run/week).",
    status: "approved",
  },
  {
    id: "abr-abn-lookup",
    sourceName: "Australian Business Register (ABR) ABN Lookup",
    domainOrScope: "abr.business.gov.au",
    contentTypes: ["verification"],
    allowedMethod: "api_or_lookup_verification",
    reuseAndRobotsBasis:
      "Official Commonwealth register for verifying ABN status, entity name, GST registration, and state/postcode.",
    rateLimitAndVolumeRule: "Lookup verification per candidate.",
    status: "approved",
  },
  {
    id: "employer-station-council-careers",
    sourceName: "Direct Station, Farm, Council & Rural Employer Career Pages",
    domainOrScope: "Official employer websites & direct employer submissions",
    contentTypes: ["job"],
    allowedMethod: "direct_owner_or_employer_permission",
    reuseAndRobotsBasis:
      "Record factual role title, town/postcode, pay/accommodation summary, and link directly to employer's application page or direct permission record.",
    rateLimitAndVolumeRule: "Manual verification; mandatory expiry date (max 30 days unless renewed).",
    status: "approved",
  },
  {
    id: "rural-community-facebook-groups",
    sourceName: "Regional Farming, Noticeboard & Rural Trade Facebook Groups",
    domainOrScope: "facebook.com/groups/* (Central West, Riverina, New England, etc.)",
    contentTypes: ["community", "service", "job"],
    allowedMethod: "direct_owner_or_employer_permission",
    reuseAndRobotsBasis:
      "Human participation and direct permission only. Never run automated scrapers against Facebook or copy private group posts without permission.",
    rateLimitAndVolumeRule:
      "Max 1 helpful regional pack post per group per fortnight, following group admin rules.",
    status: "review_required",
  },
  {
    id: "yellow-pages-truelocal",
    sourceName: "Yellow Pages / TrueLocal / Third-Party Directories",
    domainOrScope: "yellowpages.com.au / truelocal.com.au",
    contentTypes: ["verification"],
    allowedMethod: "prohibited_bulk_scrape",
    reuseAndRobotsBasis:
      "Do NOT expand bulk Yellow Pages scraping. Never fabricate synthetic google.com/search URLs to disguise provenance. Use only to locate a business's own official website.",
    rateLimitAndVolumeRule: "Zero bulk scraping.",
    status: "prohibited",
  },
  {
    id: "google-maps-places",
    sourceName: "Google Maps / Google Places API",
    domainOrScope: "google.com/maps",
    contentTypes: ["verification"],
    allowedMethod: "prohibited_bulk_scrape",
    reuseAndRobotsBasis:
      "Google Maps Terms of Service prohibit exporting or scraping Places business details into permanent third-party directory seed files.",
    rateLimitAndVolumeRule: "Zero bulk scraping or permanent seed export.",
    status: "prohibited",
  },
  {
    id: "major-job-boards",
    sourceName: "Seek / Indeed / Jora / Commercial Job Boards",
    domainOrScope: "seek.com.au / au.indeed.com / jora.com",
    contentTypes: ["job"],
    allowedMethod: "prohibited_bulk_scrape",
    reuseAndRobotsBasis:
      "Never scrape or republish third-party job-board ad copy. If a role is spotted on a job board, go to the employer's own website or contact the employer directly for permission.",
    rateLimitAndVolumeRule: "Zero job-board scraping.",
    status: "prohibited",
  },
] as const;

export interface CentralWestTownTarget {
  town: string;
  postcode: string;
  state: "NSW";
  subregion: string;
  minimumFencingOptions: number;
  minimumNonFencingServices: number;
  minimumFreightOptions: number;
}

export const CENTRAL_WEST_TOWNS: readonly CentralWestTownTarget[] = [
  {
    town: "Orange",
    postcode: "2800",
    state: "NSW",
    subregion: "Central Tablelands (Hub Base)",
    minimumFencingOptions: 5,
    minimumNonFencingServices: 8,
    minimumFreightOptions: 3,
  },
  {
    town: "Bathurst",
    postcode: "2795",
    state: "NSW",
    subregion: "Central Tablelands",
    minimumFencingOptions: 4,
    minimumNonFencingServices: 6,
    minimumFreightOptions: 2,
  },
  {
    town: "Dubbo",
    postcode: "2830",
    state: "NSW",
    subregion: "Orana / Western Plains",
    minimumFencingOptions: 5,
    minimumNonFencingServices: 8,
    minimumFreightOptions: 3,
  },
  {
    town: "Parkes",
    postcode: "2870",
    state: "NSW",
    subregion: "Central West Lachlan",
    minimumFencingOptions: 3,
    minimumNonFencingServices: 5,
    minimumFreightOptions: 2,
  },
  {
    town: "Forbes",
    postcode: "2871",
    state: "NSW",
    subregion: "Central West Lachlan",
    minimumFencingOptions: 3,
    minimumNonFencingServices: 5,
    minimumFreightOptions: 2,
  },
  {
    town: "Cowra",
    postcode: "2794",
    state: "NSW",
    subregion: "Central West Slopes",
    minimumFencingOptions: 3,
    minimumNonFencingServices: 5,
    minimumFreightOptions: 2,
  },
  {
    town: "Mudgee",
    postcode: "2850",
    state: "NSW",
    subregion: "Mid-Western Regional",
    minimumFencingOptions: 4,
    minimumNonFencingServices: 6,
    minimumFreightOptions: 2,
  },
] as const;

export interface PriorityHubCategory {
  slug: string;
  label: string;
  pillar: "service" | "freight" | "job";
  auditBaselineCount: number;
  thirtyDayTargetCount: number;
  yearOneTargetCount: number;
  whyFarmersAndWorkersNeedIt: string;
  productRelationshipNote: string;
}

export const PRIORITY_HUB_CATEGORIES: readonly PriorityHubCategory[] = [
  {
    slug: "fencing-contractor",
    label: "Fencing Contractors",
    pillar: "service",
    auditBaselineCount: 325,
    thirtyDayTargetCount: 350,
    yearOneTargetCount: 1200,
    whyFarmersAndWorkersNeedIt:
      "Core property infrastructure: boundary, exclusion (16/180/15), subdivision, cattle/sheep yards, and post-flood repairs.",
    productRelationshipNote:
      "Disclosed TradeOfferCard shown on listing; contractors may also be buyers or installation partners, but listing is 100% free.",
  },
  {
    slug: "service-earthworks",
    label: "Earthmoving, Dams & Clearing",
    pillar: "service",
    auditBaselineCount: 8,
    thirtyDayTargetCount: 25,
    yearOneTargetCount: 400,
    whyFarmersAndWorkersNeedIt:
      "Fence-line clearing, dam desilting, contour banks, road grading, and pad prep.",
    productRelationshipNote: "Pure hub utility — no product pitch required.",
  },
  {
    slug: "rural-supplies",
    label: "Rural & Fencing Supplies",
    pillar: "service",
    auditBaselineCount: 8,
    thirtyDayTargetCount: 20,
    yearOneTargetCount: 300,
    whyFarmersAndWorkersNeedIt:
      "Local independent rural stores, timber/strainer yards, and ag merchandise.",
    productRelationshipNote:
      "Keep installer vs supplier classification clean; potential trade/wholesale contact only if relevant.",
  },
  {
    slug: "welding-fabrication",
    label: "Mobile Welding & Fabrication",
    pillar: "service",
    auditBaselineCount: 6,
    thirtyDayTargetCount: 20,
    yearOneTargetCount: 350,
    whyFarmersAndWorkersNeedIt:
      "On-farm machinery repairs, custom gateways, cattle grids, and stock crate repairs.",
    productRelationshipNote: "Pure hub utility — no product pitch required.",
  },
  {
    slug: "bore-pump-water",
    label: "Bore Drilling, Solar Pumps & Stock Water",
    pillar: "service",
    auditBaselineCount: 5,
    thirtyDayTargetCount: 20,
    yearOneTargetCount: 350,
    whyFarmersAndWorkersNeedIt:
      "Trough lines, bore drilling, solar pump installs, and poly pipe trenching.",
    productRelationshipNote: "Pure hub utility — no product pitch required.",
  },
  {
    slug: "building-shed",
    label: "Rural Sheds, Silos & Stockyards",
    pillar: "service",
    auditBaselineCount: 5,
    thirtyDayTargetCount: 18,
    yearOneTargetCount: 300,
    whyFarmersAndWorkersNeedIt:
      "Hay/machinery sheds, sheep/cattle yard builds, and grain storage.",
    productRelationshipNote: "Pure hub utility (occasional gate/picket overlap only if asked).",
  },
  {
    slug: "shearing-team",
    label: "Shearing, Crutching & Livestock Contractors",
    pillar: "service",
    auditBaselineCount: 5,
    thirtyDayTargetCount: 20,
    yearOneTargetCount: 350,
    whyFarmersAndWorkersNeedIt:
      "Contract shearing teams, crutching cradles, lamb marking, and pregnancy scanning.",
    productRelationshipNote: "Pure hub utility — never pitch fencing gear.",
  },
  {
    slug: "mobile-diesel-mechanic",
    label: "Mobile Diesel & Ag Mechanics",
    pillar: "service",
    auditBaselineCount: 3,
    thirtyDayTargetCount: 20,
    yearOneTargetCount: 450,
    whyFarmersAndWorkersNeedIt:
      "Urgent paddock breakdown response for tractors, headers, trucks, and post drivers.",
    productRelationshipNote: "Pure hub utility — high farmer repeat visits.",
  },
  {
    slug: "rural-electrical",
    label: "Rural & Off-Grid Electricians",
    pillar: "service",
    auditBaselineCount: 2,
    thirtyDayTargetCount: 15,
    yearOneTargetCount: 300,
    whyFarmersAndWorkersNeedIt:
      "Shed/pump wiring, stand-alone solar, workshops, and grain-dryer power.",
    productRelationshipNote: "Pure hub utility — never pitch fencing gear.",
  },
  {
    slug: "rural-plumbing",
    label: "Rural Plumbers, Tanks & Septic",
    pillar: "service",
    auditBaselineCount: 2,
    thirtyDayTargetCount: 15,
    yearOneTargetCount: 300,
    whyFarmersAndWorkersNeedIt:
      "Rainwater tanks, homestead plumbing, septic systems, and stock reticulation.",
    productRelationshipNote: "Pure hub utility — never pitch fencing gear.",
  },
  {
    slug: "freight-all",
    label: "Rural Freight, Livestock, Hay & Machinery Carriers (8 categories)",
    pillar: "freight",
    auditBaselineCount: 13,
    thirtyDayTargetCount: 35,
    yearOneTargetCount: 600,
    whyFarmersAndWorkersNeedIt:
      "Livestock decks, hay/grain tippers, low-loader machinery floats, and general rural backloads.",
    productRelationshipNote:
      "Helps farmers move stock/gear and also builds backload carrier contacts for Orange dispatch.",
  },
  {
    slug: "jobs-all",
    label: "Rural Work & Skills Board (Confirmed Vacancies & Available Workers)",
    pillar: "job",
    auditBaselineCount: 0,
    thirtyDayTargetCount: 15,
    yearOneTargetCount: 500,
    whyFarmersAndWorkersNeedIt:
      "Connects stations, farms, and contractors with genuine workers holding tickets, licences, and references. (4 unconfirmed scraped employer records are excluded from active vacancy counts pending review).",
    productRelationshipNote: "Core free hub driver — zero commercial friction.",
  },
] as const;

export interface StarterQueueTask {
  id: string;
  code: "A01" | "A02" | "A03" | "A04" | "A05" | "A06";
  day: "Day 1" | "Day 2" | "Day 3" | "Day 4" | "Day 5";
  owner: "Ali" | "Ali (escalate to Josh)" | "Ali (handoff to Daryl)";
  priority: "P0" | "P1" | "P2";
  categorySlug: string;
  region: string;
  sourceReference: string;
  title: string;
  description: string;
  expectedResult: string;
  defaultStatus: HubTaskState;
  nextAction: string;
  dueDate: string;
  fallbackWhenBlocked: string;
  workspaceHref: string;
}

/**
 * Reconciled 5-Day Starter Plan for Ali (16–25 well-handled items per shift capacity trial).
 */
export const ALI_STARTER_QUEUE: readonly StarterQueueTask[] = [
  {
    id: "HUB-A01",
    code: "A01",
    day: "Day 1",
    owner: "Ali",
    priority: "P0",
    categorySlug: "all-categories",
    region: "Central West NSW (Orange, Bathurst, Dubbo, Parkes, Forbes, Cowra, Mudgee)",
    sourceReference: "/dashboard/admin/daily-report + /dashboard/admin/hub-queue",
    title: "Inbox Triage, Job Record Correction Check & Central West Town Matrix",
    description:
      "1) Clear any overdue enquiries or public flags in /dashboard/admin/daily-report. 2) Review the 4 quarantined scraped employer records (Martelli Orchards, Hillside Harvest, Paraway Pastoral Co., DNW Livestock Services) in the Job Hygiene Queue to check if any have a real current vacancy on their official website. 3) Review the per-town × per-category readiness matrix for Orange, Bathurst, Dubbo, Parkes, Forbes, Cowra, and Mudgee.",
    expectedResult:
      "0 unanswered real enquiries >24h; 4 job-board employer directory records checked; Central West town × category gaps identified.",
    defaultStatus: "Ready",
    nextAction:
      "Open /dashboard/admin/daily-report, verify query status is green, then inspect the Dry-Run Hygiene & Readiness tables on /dashboard/admin/hub-queue.",
    dueDate: "Day 1 (17:00 AEDT)",
    fallbackWhenBlocked:
      "If any admin query fails, switch immediately to A02 CSV hygiene review using rural_fencers_review.csv.",
    workspaceHref: "/dashboard/admin/daily-report",
  },
  {
    id: "HUB-A02",
    code: "A02",
    day: "Day 1",
    owner: "Ali (escalate to Josh)",
    priority: "P0",
    categorySlug: "fencing-contractor",
    region: "Central West NSW (Orange 2800, Bathurst 2795, Dubbo 2830)",
    sourceReference: "rural_fencers_review.csv + Duplicate Dry-Run Preview on /dashboard/admin/hub-queue",
    title: "Verify Duplicate Groups & Triage 5–8 Existing-DB Hygiene Records",
    description:
      "Work through 5–8 records per shift from rural_fencers_review.csv and the Duplicate Dry-Run table (Strathaven Rural Contracting, R & L Harvey, Sunset Fencing, Terry Richey, Timberwood, West Shear, Straight Up Fencing). Confirm official websites, check base postcodes, and record keep/merge/reclassify notes for Josh's sign-off before any database merge.",
    expectedResult:
      "5–8 hygiene/duplicate records per shift verified with official source URLs and clear merge/reclassify recommendations.",
    defaultStatus: "Ready",
    nextAction:
      "Check the Duplicate Dry-Run Preview on /dashboard/admin/hub-queue and log verification notes in /dashboard/admin/contractor-outreach.",
    dueDate: "Day 2 (13:00 AEDT)",
    fallbackWhenBlocked:
      "If a contractor website is offline or parked, mark 'Needs review' with the exact HTTP/DNS note and move to the next row.",
    workspaceHref: "/dashboard/admin/contractor-outreach",
  },
  {
    id: "HUB-A03",
    code: "A03",
    day: "Day 2",
    owner: "Ali",
    priority: "P1",
    categorySlug: "mobile-diesel-mechanic, bore-pump-water, rural-electrical, rural-plumbing, welding-fabrication, freight",
    region: "Central West NSW (2800, 2795, 2830, 2870, 2871, 2794, 2850)",
    sourceReference: "Approved Source Register (Official Business Websites + ABR ABN Lookup)",
    title: "Verified Supply Additions: Add 5–8 Non-Fencing Services or Carriers per Shift",
    description:
      "Research and add 5–8 genuine, rural-serving businesses per shift in thin Central West categories: mobile diesel mechanics, rural electricians, rural plumbers, bore/pump/water specialists, mobile welders, earthmovers, and livestock/hay/machinery carriers. Use /dashboard/directory/add with a real official website URL in source_url and keep unconfirmed phone/email private.",
    expectedResult:
      "5–8 new checked listings per shift (25–40 across the week) added via /dashboard/directory/add with official website URL, accurate base suburb/postcode, and 0 unconfirmed public phone/email leaks.",
    defaultStatus: "Ready",
    nextAction:
      "Open /dashboard/directory/add and add 5–8 verified Central West businesses today from their official websites.",
    dueDate: "Day 3 (17:00 AEDT)",
    fallbackWhenBlocked:
      "If a town has fewer businesses with standalone websites, verify ABN + public council/manufacturer locator page and record exact provenance URL.",
    workspaceHref: "/dashboard/directory/add",
  },
  {
    id: "HUB-A04",
    code: "A04",
    day: "Day 3",
    owner: "Ali",
    priority: "P1",
    categorySlug: "jobs-all",
    region: "Central West NSW",
    sourceReference: "Approved Source Register (Official Station/Farm/Employer Career Pages & Direct Permission)",
    title: "Curate 1–2 Genuine Rural Vacancies or Worker Skill Posts per Shift",
    description:
      "Source 1–2 genuine current rural job vacancies or available worker profiles per shift (5–8 across the week) from official employer career pages or direct employer permission. Never scrape Seek/Indeed/Jora ad copy and never publish an employer directory profile as a vacancy unless an open role, location, and application path are confirmed.",
    expectedResult:
      "1–2 verified rural job listings or worker availability invitations per shift with confirmed role, pay/accommodation summary (or TBC), and 30-day expiry date.",
    defaultStatus: "Ready",
    nextAction:
      "Contact 3–5 regional employers/contractors with active hiring needs and invite them to post free at /post/job.",
    dueDate: "Day 4 (17:00 AEDT)",
    fallbackWhenBlocked:
      "While waiting for employer replies, return to A03 to add 2 more verified Central West freight or bore-water businesses.",
    workspaceHref: "/jobs",
  },
  {
    id: "HUB-A05",
    code: "A05",
    day: "Day 4",
    owner: "Ali",
    priority: "P1",
    categorySlug: "fencing-contractor, service-earthworks, mobile-diesel-mechanic",
    region: "Central West NSW (Orange, Bathurst, Dubbo, Mudgee)",
    sourceReference: "/dashboard/admin/contractor-outreach (Free Hub Profile Claim Invite template)",
    title: "Send 6–10 Quality 1-to-1 Claim & Availability Invites per Shift",
    description:
      "Select 6–10 verified businesses per shift in /dashboard/admin/contractor-outreach with complete profiles and working contacts. Send the helpful 'Free Hub Profile Claim Invite' (directory_only template — zero unsolicited product pitch) or call to confirm their current booking availability.",
    expectedResult:
      "6–10 quality outbound touches logged per shift under Ali's signed-in account with accurate action type, consent status, and next follow-up date.",
    defaultStatus: "Ready",
    nextAction:
      "Filter /dashboard/admin/contractor-outreach to NSW Central West postcodes and log 6–10 personalised claim/availability invites.",
    dueDate: "Day 5 (14:00 AEDT)",
    fallbackWhenBlocked:
      "If a business has no email on file, call to confirm their service area/availability or log a note and advance to the next business.",
    workspaceHref: "/dashboard/admin/contractor-outreach",
  },
  {
    id: "HUB-A06",
    code: "A06",
    day: "Day 5",
    owner: "Ali (handoff to Daryl)",
    priority: "P1",
    categorySlug: "fencing-contractor, rural-supplies",
    region: "Central West NSW & Australia-wide",
    sourceReference: "lib/outback-products.ts + /dashboard/admin/contractor-outreach (Daryl Handoff)",
    title: "Warm Product Handoffs to Daryl, Town Readiness QA & Weekly Capacity Review",
    description:
      "1) Route any warm contractor or farmer material enquiries to Daryl using the 'Hand Product Enquiry to Daryl' button (Full Kit first, Skin Only last). 2) Complete mobile & enquiry flow QA on Central West town × category pages that have >=3 distinct verified businesses. 3) Review Week 1 trial output (time per item and quality) with Josh.",
    expectedResult:
      "Warm product enquiries handed to Daryl; town × category QA checks recorded with tester + timestamp + URL; Week 1 trial targets reviewed.",
    defaultStatus: "Ready",
    nextAction:
      "Check /dashboard/admin/contractor-outreach for any warm material enquiries, hand them to Daryl, and review the Town × Category Readiness table.",
    dueDate: "Day 5 (17:00 AEDT)",
    fallbackWhenBlocked:
      "If zero product enquiries arrived this week, report 0 honestly — never force product pitches onto directory contacts.",
    workspaceHref: "/dashboard/admin/contractor-outreach",
  },
] as const;

export interface DailyScheduleBlock {
  blockNumber: string;
  timeAllocation: string;
  title: string;
  description: string;
  primaryRoute: string;
  completionStandard: string;
}

/**
 * Reconciled Daily Time Budget (360 mins = 6 hours core blocks; 16–25 well-handled items/shift).
 */
export const ALI_DAILY_SCHEDULE: readonly DailyScheduleBlock[] = [
  {
    blockNumber: "01",
    timeAllocation: "45 mins (Start of shift)",
    title: "1. What needs a response now? (Enquiries, Flags & Quote Forwarding)",
    description:
      "Check /dashboard/admin/daily-report and /dashboard/admin/enquiries. Forward any genuine farmer quote request on a listing the owner hasn't claimed to that specific business and mark forwarded. Flag spam. Hand any warm Outback Fencing material requests to Daryl.",
    primaryRoute: "/dashboard/admin/daily-report",
    completionStandard: "0 real farmer enquiries waiting >24h; 0 unreviewed public flags.",
  },
  {
    blockNumber: "02",
    timeAllocation: "75 mins (~5–8 records)",
    title: "2. Which public records need checking or correcting? (Hygiene & Dedup)",
    description:
      "Check 5–8 existing rows in rural_fencers_review.csv or the Duplicate/Job Hygiene queues. Verify official websites, fix wrong categories, confirm rural postcodes, and never overwrite claimed or deleted_by_admin rows.",
    primaryRoute: "/dashboard/admin/contractor-outreach",
    completionStandard: "5–8 existing or staged review rows checked or corrected with official source URLs.",
  },
  {
    blockNumber: "03",
    timeAllocation: "150 mins (~5–8 businesses or 1–2 genuine jobs)",
    title: "3. Which useful businesses or genuine jobs should we add next?",
    description:
      "Research and verify 5–8 real rural businesses in thin Central West categories (mechanics, bore/water, electrical, plumbing, earthworks, carriers) or 1–2 genuine employer-confirmed rural vacancies. Add via /dashboard/directory/add with official source_url and private unconfirmed contacts.",
    primaryRoute: "/dashboard/directory/add",
    completionStandard: "5–8 verified rural businesses or 1–2 genuine confirmed jobs added with real source URLs.",
  },
  {
    blockNumber: "04",
    timeAllocation: "60 mins (~6–10 quality outbound touches)",
    title: "4. Who is ready to claim or update their profile? (1-to-1 Outreach)",
    description:
      "Send 6–10 personalised 1-to-1 'Free Hub Profile Claim Invite' messages or phone check-ins to verified businesses and complete due follow-ups. Keep directory claim help separate from product sales.",
    primaryRoute: "/dashboard/admin/contractor-outreach",
    completionStandard: "6–10 quality outbound touches logged under your signed-in account with next follow-up date.",
  },
  {
    blockNumber: "05",
    timeAllocation: "30 mins (End of shift)",
    title: "5 & 6. Are enquiries reaching responsive businesses & which towns are ready to promote?",
    description:
      "Check enquiry response outcomes and inspect the Town × Category Readiness Matrix on /dashboard/admin/hub-queue. Record mobile/enquiry QA only for cells you actually tested.",
    primaryRoute: "/dashboard/admin/hub-queue",
    completionStandard: "16–25 total well-handled items completed across the shift; tomorrow's town × category focus queued.",
  },
] as const;

export const ALI_FALLBACK_LADDER: readonly {
  whenBlockedBy: string;
  switchImmediatelyTo: string;
}[] = [
  {
    whenBlockedBy: "Waiting on a business owner or employer to reply to an email/call",
    switchImmediatelyTo:
      "Do NOT wait or send repeat messages within the 14-day cooldown. Log the touch + follow-up date (+7 days) and switch to Block 03 (adding 5–8 verified rural services in thin Central West categories via /dashboard/directory/add).",
  },
  {
    whenBlockedBy: "Waiting on Josh to approve a claim (/dashboard/admin/claims) or duplicate merge",
    switchImmediatelyTo:
      "Set task state to 'Needs review' with a 1-line note for Josh, then work Block 02 (checking 5–8 rows in rural_fencers_review.csv).",
  },
  {
    whenBlockedBy: "Waiting on Daryl to price a whole-fence, Fixed Knot, or freight quote",
    switchImmediatelyTo:
      "Click 'Hand Product Enquiry to Daryl' (sets daryl_handoff=handed_to_daryl), never invent a price, and return to hub directory verification.",
  },
  {
    whenBlockedBy: "Current town × category cell has reached >=3 distinct verified options",
    switchImmediatelyTo:
      "Move to the next thin category in that Central West town (e.g. mobile diesel mechanic, bore water, electrical, plumbing, freight) before expanding to the next regional wave.",
  },
] as const;

/**
 * Reconciled One-Week Capacity Trial Targets (Section 8 of Review Brief).
 * Replaces the old 38–45 items/day targets with an internally consistent 16–25 items/shift trial.
 */
export const ALI_TRIAL_TARGETS = {
  dailyHygieneRecordsRange: [5, 8] as const,
  dailyVerifiedAdditionsRange: [5, 8] as const,
  dailyGenuineJobsRange: [1, 2] as const,
  dailyQualityOutreachRange: [6, 10] as const,
  dailyTotalWellHandledItemsRange: [16, 25] as const,
  dailyNewVerifiedListingsTarget: 6,
  weeklyNewVerifiedListingsTarget: 30,
  dailyOutreachActionsTarget: 8,
  weeklyOutreachActionsTarget: 40,
  weeklyNewJobsTarget: 6,
  targetNonFencingSharePercent: 70,
  maxEnquirySlaHours: 24,
} as const;

// Backwards-compatible alias pointing to the reconciled trial targets
export const ALI_HYPERGROWTH_KPI_TARGETS = ALI_TRIAL_TARGETS;

// ---------------------------------------------------------------------------
// Section 3: Honest Time Windows in Australia/Sydney
// ---------------------------------------------------------------------------

export interface SydneyTimeWindows {
  nowIso: string;
  sydneyDateString: string;
  sydneyFormattedNow: string;
  todayStartIso: string;
  weekStartIso: string;
  rolling24hStartIso: string;
  rolling7dStartIso: string;
  freshnessLabel: "Updated when this page loads";
}

function getSydneyOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    timeZoneName: "shortOffset",
  }).formatToParts(date);
  const tzVal = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+10";
  const match = tzVal.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 600;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number.parseInt(match[2], 10);
  const mins = match[3] ? Number.parseInt(match[3], 10) : 0;
  return sign * (hours * 60 + mins);
}

/** The instant a Sydney calendar day starts, including the two daylight-saving Sundays. */
function sydneyMidnightMs(year: number, month: number, day: number): number {
  const wallMs = Date.UTC(year, month - 1, day);
  // The clocks change at 2-3 am, so the offset at UTC midnight (10-11 am in Sydney) can be
  // the wrong side of the change. Read it again at the first guess, which is near midnight.
  const guessMs = wallMs - getSydneyOffsetMinutes(new Date(wallMs)) * 60 * 1000;
  return wallMs - getSydneyOffsetMinutes(new Date(guessMs)) * 60 * 1000;
}

/**
 * Computes exact `Today` (00:00 Australia/Sydney) and `This week` (Monday 00:00 Australia/Sydney)
 * boundaries alongside rolling 24h / 7d windows so dashboard metrics never confuse rolling
 * windows with Sydney calendar days.
 */
export function computeSydneyTimeWindows(now: Date = new Date()): SydneyTimeWindows {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(now);

  const year = Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "2026", 10);
  const month = Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "10", 10);
  const day = Number.parseInt(parts.find((p) => p.type === "day")?.value ?? "21", 10);
  const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "Wed";

  const weekdayIndexMap: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const daysSinceMonday = weekdayIndexMap[weekdayStr] ?? 0;

  const todayStartMs = sydneyMidnightMs(year, month, day);
  const weekStartMs = sydneyMidnightMs(year, month, day - daysSinceMonday);

  const sydneyFormattedNow = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(now);

  return {
    nowIso: now.toISOString(),
    sydneyDateString: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    sydneyFormattedNow,
    todayStartIso: new Date(todayStartMs).toISOString(),
    weekStartIso: new Date(weekStartMs).toISOString(),
    rolling24hStartIso: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
    rolling7dStartIso: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    freshnessLabel: "Updated when this page loads",
  };
}

// ---------------------------------------------------------------------------
// Section 2: Actor-Attributed Activity & Outreach Event Deduplication
// ---------------------------------------------------------------------------

export type ActorBucket =
  | "ali"
  | "other_staff"
  | "bulk_import_or_seed"
  | "customer_self_service"
  | "unattributed_historical";

export interface AttributableListingRow {
  id: string;
  created_at: string;
  user_id?: string | null;
  created_by?: string | null;
  data_source?: string | null;
  source_platform?: string | null;
  source_url?: string | null;
  status?: string | null;
  kind?: string | null;
  metadata?: Record<string, unknown> | null;
  business?: {
    claim_status?: string | null;
    claimed_by?: string | null;
    website_url?: string | null;
  } | null;
}

export interface ListingAttributionResult {
  actorBucket: ActorBucket;
  isVerifiedAddition: boolean;
  reason: string;
}

/**
 * Classifies how a listing was created so bulk scrapes, customer self-service posts,
 * and unattributed historical records are never misreported as Ali's personal output.
 */
export function classifyListingCreationAttribution(
  row: AttributableListingRow,
  aliUserIds: ReadonlySet<string>,
  staffUserIds?: ReadonlySet<string>
): ListingAttributionResult {
  const actorId = row.created_by ?? row.user_id ?? null;
  const meta = row.metadata ?? {};
  const addedByStaff = Boolean(meta.added_by_staff_id || meta.added_via === "directory_add");
  const staffActorId =
    (typeof meta.added_by_staff_id === "string" ? meta.added_by_staff_id : null) ??
    actorId;

  const hasVerifiedSource =
    isVerifiedPublicSourceUrl(row.source_url) ||
    isVerifiedPublicSourceUrl(row.business?.website_url);
  const ownerClaimed = isBusinessOwnerClaimed({
    claimStatus: row.business?.claim_status,
    userId: row.user_id,
    claimedBy: row.business?.claimed_by,
    dataSource: row.data_source,
  });

  if (staffActorId && aliUserIds.has(staffActorId)) {
    return {
      actorBucket: "ali",
      isVerifiedAddition: hasVerifiedSource || ownerClaimed,
      reason: hasVerifiedSource
        ? "Added by Ali with verified public source URL"
        : "Added by Ali (awaiting verified source URL)",
    };
  }

  if (
    staffActorId &&
    (addedByStaff || (staffUserIds && staffUserIds.has(staffActorId)))
  ) {
    return {
      actorBucket: "other_staff",
      isVerifiedAddition: hasVerifiedSource || ownerClaimed,
      reason: "Added by other staff/admin account",
    };
  }

  if (row.data_source === "first_party" || row.data_source === "claimed" || ownerClaimed) {
    return {
      actorBucket: "customer_self_service",
      isVerifiedAddition: true,
      reason: "Created or claimed directly by business owner / member",
    };
  }

  if (row.data_source === "scraped") {
    return {
      actorBucket: "bulk_import_or_seed",
      isVerifiedAddition: hasVerifiedSource,
      reason: "Seeded via directory import / adapter",
    };
  }

  return {
    actorBucket: "unattributed_historical",
    isVerifiedAddition: hasVerifiedSource,
    reason: "Historical record without actor attribution",
  };
}

export type OutreachEventCategory =
  | "invitation_sent"
  | "call_attempted"
  | "conversation_completed"
  | "reply_received"
  | "profile_claimed"
  | "availability_confirmed"
  | "admin_note_or_status";

export interface RawOutreachEventRow {
  id: string;
  business_id: string;
  action: string;
  contact_method?: string | null;
  outreach_status?: string | null;
  note?: string | null;
  assigned_to?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface OutreachBreakdownCounters {
  outboundTouchesTotal: number;
  invitationsSent: number;
  callsAttempted: number;
  conversationsCompleted: number;
  repliesReceived: number;
  profilesClaimed: number;
  availabilityConfirmed: number;
  adminNotesOrStatusChanges: number;
}

export interface ClassifiedOutreachSummary {
  byAli: OutreachBreakdownCounters;
  byOtherStaff: OutreachBreakdownCounters;
  bySelfServiceOrOwner: OutreachBreakdownCounters;
  unattributedHistorical: OutreachBreakdownCounters;
  siteWide: OutreachBreakdownCounters;
  duplicatesSuppressedCount: number;
}

function emptyOutreachCounters(): OutreachBreakdownCounters {
  return {
    outboundTouchesTotal: 0,
    invitationsSent: 0,
    callsAttempted: 0,
    conversationsCompleted: 0,
    repliesReceived: 0,
    profilesClaimed: 0,
    availabilityConfirmed: 0,
    adminNotesOrStatusChanges: 0,
  };
}

export function classifySingleOutreachEvent(
  ev: RawOutreachEventRow
): OutreachEventCategory {
  const action = (ev.action ?? "").toLowerCase();
  const status = (ev.outreach_status ?? "").toLowerCase();
  const note = (ev.note ?? "").toLowerCase();

  // record_contractor_outreach stamps the business's CURRENT status on every
  // event, so a status is only news on an explicit status change. What staff did
  // comes from the action.

  // A profile claim ('joined') is an outcome, NEVER an outbound invitation sent!
  if (action === "joined") return "profile_claimed";

  if (action === "emailed" || action === "sms" || action === "whatsapp") {
    return "invitation_sent";
  }

  if (action === "called") {
    if (status === "attempted" || note.includes("no answer") || note.includes("voicemail")) {
      return "call_attempted";
    }
    return "conversation_completed";
  }

  if (action === "status_changed") {
    if (status === "joined") return "profile_claimed";
    if (status === "interested") return "reply_received";
    if (status === "invite_sent") return "invitation_sent";
    return "admin_note_or_status";
  }

  if (action === "note") {
    if (note.includes("availability confirmed") || note.includes("confirmed availability")) {
      return "availability_confirmed";
    }
    if (note.includes("replied") || note.includes("reply received")) return "reply_received";
  }

  return "admin_note_or_status";
}

function addEventToCounters(
  counters: OutreachBreakdownCounters,
  category: OutreachEventCategory
) {
  switch (category) {
    case "invitation_sent":
      counters.invitationsSent += 1;
      counters.outboundTouchesTotal += 1;
      break;
    case "call_attempted":
      counters.callsAttempted += 1;
      counters.outboundTouchesTotal += 1;
      break;
    case "conversation_completed":
      counters.conversationsCompleted += 1;
      counters.outboundTouchesTotal += 1;
      break;
    case "reply_received":
      counters.repliesReceived += 1;
      break;
    case "profile_claimed":
      counters.profilesClaimed += 1;
      break;
    case "availability_confirmed":
      counters.availabilityConfirmed += 1;
      break;
    case "admin_note_or_status":
      counters.adminNotesOrStatusChanges += 1;
      break;
  }
}

/**
 * Classifies outreach events by server-authenticated actor (`created_by`), separates
 * `profile_claimed` outcomes from outbound touches, and suppresses retry/repeated clicks
 * within `dedupeWindowMinutes` (default 15 mins). A contact (call, email, SMS, WhatsApp) is
 * a retry only when its action, note and status match the last one, the same rule
 * recordOutreach saves by. Other events match on business + category + actor.
 */
export function classifyAndDeduplicateOutreachEvents(
  events: readonly RawOutreachEventRow[],
  aliUserIds: ReadonlySet<string>,
  staffUserIds?: ReadonlySet<string>,
  dedupeWindowMinutes = 15
): ClassifiedOutreachSummary {
  const byAli = emptyOutreachCounters();
  const byOtherStaff = emptyOutreachCounters();
  const bySelfServiceOrOwner = emptyOutreachCounters();
  const unattributedHistorical = emptyOutreachCounters();
  const siteWide = emptyOutreachCounters();

  const sorted = [...events].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  const lastSeenByKey = new Map<string, number>();
  const lastContactByKey = new Map<string, { details: string; ts: number }>();
  const inviteStatusOnlyByKey = new Map<string, number>();
  const lastNoteByBusiness = new Map<string, string>();
  const windowMs = dedupeWindowMinutes * 60 * 1000;
  let duplicatesSuppressedCount = 0;

  for (const ev of sorted) {
    let category = classifySingleOutreachEvent(ev);
    // Saving details carries the previous note forward. The same words again are
    // not a second reply or a second availability confirmation.
    const noteText = parseSalesMetaFromNote(ev.note).cleanNote;
    if (
      ev.action === "note" &&
      noteText !== "" &&
      lastNoteByBusiness.get(ev.business_id) === noteText
    ) {
      category = "admin_note_or_status";
    }
    if (noteText !== "") lastNoteByBusiness.set(ev.business_id, noteText);
    const actorKey = ev.created_by ?? "unattributed";
    const dedupeKey = `${ev.business_id}::${category}::${actorKey}`;
    const ts = new Date(ev.created_at).getTime();

    const isRecent = (prev: number | undefined) =>
      prev !== undefined && ts - prev >= 0 && ts - prev <= windowMs;

    const action = (ev.action ?? "").toLowerCase();
    let isRepeat: boolean;
    if (["called", "emailed", "sms", "whatsapp"].includes(action)) {
      const contactKey = `${ev.business_id}::${action}::${actorKey}`;
      const details = JSON.stringify([ev.note ?? "", ev.outreach_status ?? ""]);
      const prev = lastContactByKey.get(contactKey);
      isRepeat = prev?.details === details && isRecent(prev.ts);
      if (!isRepeat) lastContactByKey.set(contactKey, { details, ts });
      // "Invite sent" was marked first, then the message was logged: one contact.
      if (!isRepeat && isRecent(inviteStatusOnlyByKey.get(dedupeKey))) {
        inviteStatusOnlyByKey.delete(dedupeKey);
        isRepeat = true;
      }
    } else {
      isRepeat = isRecent(lastSeenByKey.get(dedupeKey));
      if (!isRepeat && category === "invitation_sent") {
        inviteStatusOnlyByKey.set(dedupeKey, ts);
      }
    }
    if (isRepeat) {
      duplicatesSuppressedCount += 1;
      continue;
    }
    lastSeenByKey.set(dedupeKey, ts);

    addEventToCounters(siteWide, category);

    if (!ev.created_by) {
      // Unattributed historical records stay explicitly unattributed
      addEventToCounters(unattributedHistorical, category);
    } else if (aliUserIds.has(ev.created_by)) {
      addEventToCounters(byAli, category);
    } else if (
      category === "profile_claimed" &&
      (!staffUserIds || !staffUserIds.has(ev.created_by))
    ) {
      addEventToCounters(bySelfServiceOrOwner, category);
    } else if (!staffUserIds || staffUserIds.has(ev.created_by)) {
      addEventToCounters(byOtherStaff, category);
    } else {
      addEventToCounters(bySelfServiceOrOwner, category);
    }
  }

  return {
    byAli,
    byOtherStaff,
    bySelfServiceOrOwner,
    unattributedHistorical,
    siteWide,
    duplicatesSuppressedCount,
  };
}

// ---------------------------------------------------------------------------
// Section 4: Evidence-Based Town × Category Readiness Gates
// ---------------------------------------------------------------------------

export type GateCheckStatus = "passed" | "failed" | "not_checked";

export interface GateCheckDetail {
  key:
    | "supply_minimum"
    | "source_or_claim_provenance"
    | "freshness_60_days"
    | "mobile_and_enquiry_qa";
  label: string;
  status: GateCheckStatus;
  evidence: string;
}

export interface TownCategoryListingEvidence {
  id: string;
  slug: string;
  title: string;
  postcode: string;
  state?: string | null;
  created_at?: string | null;
  data_source?: string | null;
  source_url?: string | null;
  user_id?: string | null;
  business_id?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  last_verified_at?: string | null;
  public_source_checked_at?: string | null;
  owner_confirmed_at?: string | null;
  claimed_at?: string | null;
  metadata?: Record<string, unknown> | null;
  business?: {
    claim_status?: string | null;
    claimed_by?: string | null;
    claimed_at?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
    website_url?: string | null;
  } | null;
}

export interface ExplicitQaRecord {
  testedBy: string;
  testedAt: string;
  testedUrl: string;
  passed: boolean;
  notes?: string | null;
}

export interface ManualReadinessOverride {
  overriddenByUserId: string;
  overriddenByName: string;
  overriddenAt: string;
  reason: string;
}

export interface TownCategoryReadinessEvaluation {
  town: string;
  postcode: string;
  categorySlug: string;
  categoryLabel: string;
  minimumRequired: number;
  rawListingCount: number;
  duplicateListingsExcluded: number;
  distinctVerifiedBusinessCount: number;
  ownerConfirmedCount: number;
  publicSourceCheckedCount: number;
  missingOrInvalidSourceCount: number;
  checks: GateCheckDetail[];
  readyToPromote: boolean;
  overallStatus: "passed" | "failed" | "not_checked" | "manual_override";
  manualOverride: ManualReadinessOverride | null;
}

/**
 * Evaluates promotion readiness for a single (town, postcode, category) cell.
 * - Never pools listings across different towns.
 * - Excludes duplicate records for the same business from coverage totals.
 * - Fails source check when `source_url` is null, empty, malformed, or a search query URL
 *   (unless the business has an approved owner claim).
 * - Calculates the 60-day freshness gate from real verification/claim timestamps (never hardcoded true).
 * - Requires an explicit QA record for mobile/enquiry flow (otherwise `not_checked`).
 */
export function evaluateTownCategoryReadiness(params: {
  town: string;
  postcode: string;
  categorySlug: string;
  categoryLabel: string;
  minimumRequired?: number;
  listings: readonly TownCategoryListingEvidence[];
  qaRecord?: ExplicitQaRecord | null;
  manualOverride?: ManualReadinessOverride | null;
  now?: Date;
}): TownCategoryReadinessEvaluation {
  const now = params.now ?? new Date();
  const minimumRequired = params.minimumRequired ?? 3;

  // Filter strictly to this town's postcode so plentiful Orange rows never conceal an empty Bathurst cell
  const cellRows = params.listings.filter(
    (r) => (r.postcode ?? "").trim() === params.postcode.trim()
  );

  const deduped = deduplicateDirectoryListings(cellRows);
  const uniqueRows = deduped.uniqueListings;
  const rawListingCount = deduped.rawListingCount;
  const duplicateListingsExcluded = Math.max(0, rawListingCount - uniqueRows.length);

  let ownerConfirmedCount = 0;
  let publicSourceCheckedCount = 0;
  let missingOrInvalidSourceCount = 0;
  let staleOver60DaysCount = 0;
  let missingFreshnessTimestampCount = 0;

  const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;

  for (const row of uniqueRows) {
    const biz = Array.isArray(row.business) ? row.business[0] : row.business;
    const ownerClaimed = isBusinessOwnerClaimed({
      claimStatus: biz?.claim_status,
      userId: row.user_id,
      claimedBy: biz?.claimed_by,
      dataSource: row.data_source,
    });
    const validSource = isVerifiedPublicSourceUrl(row.source_url);

    if (ownerClaimed) {
      ownerConfirmedCount += 1;
    } else if (validSource) {
      publicSourceCheckedCount += 1;
    } else {
      missingOrInvalidSourceCount += 1;
    }

    const meta = row.metadata ?? {};
    // Any of these confirms the business, so the latest one decides. A renewal check
    // (/dashboard/admin/expiring) counts only when staff found the business trading.
    const confirmedAtMs = [
      row.owner_confirmed_at,
      row.claimed_at,
      biz?.claimed_at,
      row.last_verified_at,
      row.public_source_checked_at,
      meta.public_source_checked_at,
      meta.last_verified_at,
      meta.last_check_result === "trading" ? meta.last_checked_at : null,
    ]
      .map((v) => (typeof v === "string" ? new Date(v).getTime() : Number.NaN))
      .filter((ms) => !Number.isNaN(ms));

    if (confirmedAtMs.length === 0) {
      missingFreshnessTimestampCount += 1;
    } else if (now.getTime() - Math.max(...confirmedAtMs) > sixtyDaysMs) {
      staleOver60DaysCount += 1;
    }
  }

  const distinctVerifiedBusinessCount = ownerConfirmedCount + publicSourceCheckedCount;

  // 1. Supply minimum check
  const supplyCheck: GateCheckDetail =
    distinctVerifiedBusinessCount >= minimumRequired
      ? {
          key: "supply_minimum",
          label: `Minimum ${minimumRequired} distinct verified businesses in ${params.town}`,
          status: "passed",
          evidence: `${distinctVerifiedBusinessCount} distinct verified businesses (${rawListingCount} raw rows, ${duplicateListingsExcluded} duplicates excluded).`,
        }
      : {
          key: "supply_minimum",
          label: `Minimum ${minimumRequired} distinct verified businesses in ${params.town}`,
          status: "failed",
          evidence: `Only ${distinctVerifiedBusinessCount} distinct verified business(es) in ${params.town} (${params.postcode}) for ${params.categoryLabel} (need ${minimumRequired}; ${duplicateListingsExcluded} duplicate row(s) excluded).`,
        };

  // 2. Source URL or owner claim provenance check (null source_url FAILS unless owner-claimed)
  const provenanceCheck: GateCheckDetail =
    uniqueRows.length === 0
      ? {
          key: "source_or_claim_provenance",
          label: "Verified official source URL or owner claim on every listing",
          status: "failed",
          evidence: "No listings in this town × category cell.",
        }
      : missingOrInvalidSourceCount === 0
        ? {
            key: "source_or_claim_provenance",
            label: "Verified official source URL or owner claim on every listing",
            status: "passed",
            evidence: `${ownerConfirmedCount} owner-confirmed, ${publicSourceCheckedCount} with verified official source_url (0 missing/search URLs).`,
          }
        : {
            key: "source_or_claim_provenance",
            label: "Verified official source URL or owner claim on every listing",
            status: "failed",
            evidence: `${missingOrInvalidSourceCount} of ${uniqueRows.length} business(es) have null, empty, or synthetic search source_url without an owner claim.`,
          };

  // 3. 60-day freshness gate from real timestamps (never hardcoded true)
  const freshnessCheck: GateCheckDetail =
    uniqueRows.length === 0
      ? {
          key: "freshness_60_days",
          label: "Verified or owner-confirmed within 60 days",
          status: "not_checked",
          evidence: "No listings in cell.",
        }
      : staleOver60DaysCount > 0
        ? {
            key: "freshness_60_days",
            label: "Verified or owner-confirmed within 60 days",
            status: "failed",
            evidence: `${staleOver60DaysCount} listing(s) were last verified >60 days ago.`,
          }
        : missingFreshnessTimestampCount > 0
          ? {
              key: "freshness_60_days",
              label: "Verified or owner-confirmed within 60 days",
              status: "not_checked",
              evidence: `${missingFreshnessTimestampCount} of ${uniqueRows.length} listing(s) have no recorded public_source_checked_at or owner_confirmed_at timestamp yet.`,
            }
          : {
              key: "freshness_60_days",
              label: "Verified or owner-confirmed within 60 days",
              status: "passed",
              evidence: `All ${uniqueRows.length} distinct business(es) have verification or owner confirmation timestamps within 60 days.`,
            };

  // 4. Mobile & enquiry flow QA check (never hardcoded true)
  const qa = params.qaRecord ?? null;
  const qaCheck: GateCheckDetail = !qa
    ? {
        key: "mobile_and_enquiry_qa",
        label: "Mobile layout & enquiry/claim flow QA check",
        status: "not_checked",
        evidence: "Not yet tested — requires explicit QA record (tester, timestamp, tested URL).",
      }
    : qa.passed && qa.testedBy && qa.testedAt && qa.testedUrl
      ? {
          key: "mobile_and_enquiry_qa",
          label: "Mobile layout & enquiry/claim flow QA check",
          status: "passed",
          evidence: `Passed QA by ${qa.testedBy} at ${qa.testedAt} on ${qa.testedUrl}.`,
        }
      : {
          key: "mobile_and_enquiry_qa",
          label: "Mobile layout & enquiry/claim flow QA check",
          status: "failed",
          evidence: `Failed QA by ${qa.testedBy || "staff"} at ${qa.testedAt || "unknown"} on ${qa.testedUrl || "cell URL"}${qa.notes ? `: ${qa.notes}` : ""}.`,
        };

  const checks: GateCheckDetail[] = [
    supplyCheck,
    provenanceCheck,
    freshnessCheck,
    qaCheck,
  ];

  const allPassed = checks.every((c) => c.status === "passed");
  const anyFailed = checks.some((c) => c.status === "failed");
  const validOverride =
    params.manualOverride &&
    params.manualOverride.reason.trim().length >= 10 &&
    params.manualOverride.overriddenByUserId.trim().length > 0
      ? params.manualOverride
      : null;

  const readyToPromote = allPassed || Boolean(validOverride);
  const overallStatus: TownCategoryReadinessEvaluation["overallStatus"] = allPassed
    ? "passed"
    : validOverride
      ? "manual_override"
      : anyFailed
        ? "failed"
        : "not_checked";

  return {
    town: params.town,
    postcode: params.postcode,
    categorySlug: params.categorySlug,
    categoryLabel: params.categoryLabel,
    minimumRequired,
    rawListingCount,
    duplicateListingsExcluded,
    distinctVerifiedBusinessCount,
    ownerConfirmedCount,
    publicSourceCheckedCount,
    missingOrInvalidSourceCount,
    checks,
    readyToPromote,
    overallStatus,
    manualOverride: validOverride,
  };
}

export interface PromotionReadinessInput {
  categorySlug: string;
  regionLabel: string;
  activeVerifiedListingsCount: number;
  allHaveVerifiedSourceOrClaim: boolean;
  allRefreshedWithin60Days: boolean | "not_checked";
  mobileAndEnquiryFlowChecked: boolean | "not_checked";
}

export interface PromotionReadinessResult {
  readyToPromote: boolean;
  minimumRequired: number;
  passedChecks: string[];
  blockingGaps: string[];
  notCheckedItems: string[];
}

/**
 * Evaluates whether a category + region page is genuinely useful enough to promote.
 * Supports `not_checked` states so unverified freshness or QA checks are never assumed true.
 */
export function evaluateCategoryTownReadiness(
  input: PromotionReadinessInput
): PromotionReadinessResult {
  const minimumRequired = 3;
  const passedChecks: string[] = [];
  const blockingGaps: string[] = [];
  const notCheckedItems: string[] = [];

  if (input.activeVerifiedListingsCount >= minimumRequired) {
    passedChecks.push(
      `Has ${input.activeVerifiedListingsCount} distinct active verified options (minimum ${minimumRequired} met).`
    );
  } else {
    blockingGaps.push(
      `Only ${input.activeVerifiedListingsCount} distinct active verified listings in ${input.regionLabel} for ${input.categorySlug} (need at least ${minimumRequired} before promoting).`
    );
  }

  if (input.allHaveVerifiedSourceOrClaim) {
    passedChecks.push(
      "All spotlighted listings have a verified official source URL or approved owner claim."
    );
  } else {
    blockingGaps.push(
      "One or more listings have missing, unverified, or synthetic search source URLs without an owner claim."
    );
  }

  if (input.allRefreshedWithin60Days === true) {
    passedChecks.push("All listings were verified or owner-confirmed within the last 60 days.");
  } else if (input.allRefreshedWithin60Days === "not_checked") {
    notCheckedItems.push(
      "60-day freshness check not yet completed (requires public_source_checked_at or owner_confirmed_at timestamps)."
    );
  } else {
    blockingGaps.push("Stale listings (>60 days since verification) must be refreshed before promotion.");
  }

  if (input.mobileAndEnquiryFlowChecked === true) {
    passedChecks.push("Mobile layout and quote-forwarding / claim links tested with QA record.");
  } else if (input.mobileAndEnquiryFlowChecked === "not_checked") {
    notCheckedItems.push(
      "Mobile page view and enquiry/claim link QA check not yet recorded."
    );
  } else {
    blockingGaps.push("Mobile page view and enquiry/claim link QA check failed or not completed.");
  }

  return {
    readyToPromote: blockingGaps.length === 0 && notCheckedItems.length === 0,
    minimumRequired,
    passedChecks,
    blockingGaps,
    notCheckedItems,
  };
}

// ---------------------------------------------------------------------------
// Optional Secondary Strategy Drawer Data (Waves & 5-Year Vision)
// ---------------------------------------------------------------------------

export interface RegionalConquestWave {
  waveId: string;
  waveTitle: string;
  timeframe: string;
  stateScope: string;
  targetTowns: string[];
  targetNewVerifiedListings: number;
  targetClaimedProfiles: number;
  targetActiveJobs: number;
  unlockCriteria: string;
}

export const NATIONAL_CONQUEST_WAVES: readonly RegionalConquestWave[] = [
  {
    waveId: "WAVE-1",
    waveTitle: "Wave 1: Central West & Orana NSW (Current Focus)",
    timeframe: "Current Phase",
    stateScope: "NSW",
    targetTowns: [
      "Orange (2800)",
      "Bathurst (2795)",
      "Dubbo (2830)",
      "Parkes (2870)",
      "Forbes (2871)",
      "Cowra (2794)",
      "Mudgee (2850)",
      "Molong (2866)",
      "Wellington (2820)",
    ],
    targetNewVerifiedListings: 150,
    targetClaimedProfiles: 25,
    targetActiveJobs: 15,
    unlockCriteria: "Active now — pass all 4 evidence gates (>=3 distinct verified businesses per cell) across Central West towns.",
  },
  {
    waveId: "WAVE-2",
    waveTitle: "Wave 2: Riverina & South West Slopes NSW",
    timeframe: "Next Phase (after Central West readiness gates pass)",
    stateScope: "NSW",
    targetTowns: [
      "Wagga Wagga (2650)",
      "Griffith (2680)",
      "Albury (2640)",
      "Young (2594)",
      "Cootamundra (2590)",
      "Narrandera (2700)",
      "Deniliquin (2710)",
      "Hay (2711)",
      "West Wyalong (2671)",
    ],
    targetNewVerifiedListings: 200,
    targetClaimedProfiles: 30,
    targetActiveJobs: 20,
    unlockCriteria: "Unlocks after Orange, Bathurst & Dubbo pass readiness gates in priority categories.",
  },
  {
    waveId: "WAVE-3",
    waveTitle: "Wave 3: New England, North West Slopes, Hunter & Southern Tablelands NSW",
    timeframe: "Future NSW Expansion",
    stateScope: "NSW",
    targetTowns: [
      "Tamworth (2340)",
      "Armidale (2350)",
      "Moree (2400)",
      "Narrabri (2390)",
      "Gunnedah (2380)",
      "Inverell (2360)",
      "Scone (2337)",
      "Goulburn (2580)",
      "Yass (2582)",
    ],
    targetNewVerifiedListings: 250,
    targetClaimedProfiles: 35,
    targetActiveJobs: 25,
    unlockCriteria: "Unlocks after Wave 2 reaches readiness density.",
  },
  {
    waveId: "WAVE-4",
    waveTitle: "Wave 4: Regional Victoria",
    timeframe: "Interstate Stage 1",
    stateScope: "VIC",
    targetTowns: [
      "Bendigo (3550)",
      "Ballarat (3350)",
      "Shepparton (3630)",
      "Echuca (3564)",
      "Horsham (3400)",
      "Hamilton (3300)",
      "Warrnambool (3280)",
      "Mildura (3500)",
      "Sale (3850)",
    ],
    targetNewVerifiedListings: 400,
    targetClaimedProfiles: 60,
    targetActiveJobs: 40,
    unlockCriteria: "Unlocks after NSW corridors are established.",
  },
  {
    waveId: "WAVE-5",
    waveTitle: "Wave 5: Regional Queensland",
    timeframe: "Interstate Stage 2",
    stateScope: "QLD",
    targetTowns: [
      "Toowoomba (4350)",
      "Dalby (4405)",
      "Goondiwindi (4390)",
      "Roma (4455)",
      "Warwick (4370)",
      "Emerald (4720)",
      "Rockhampton (4700)",
    ],
    targetNewVerifiedListings: 400,
    targetClaimedProfiles: 60,
    targetActiveJobs: 40,
    unlockCriteria: "Unlocks after Victoria stage.",
  },
  {
    waveId: "WAVE-6",
    waveTitle: "Wave 6: Regional SA, WA, Tasmania & Northern Territory",
    timeframe: "Interstate Stage 3",
    stateScope: "SA / WA / TAS / NT",
    targetTowns: [
      "Mount Gambier (5290)",
      "Naracoorte (5271)",
      "Northam (6401)",
      "Geraldton (6530)",
      "Launceston (7250)",
      "Alice Springs (0870)",
    ],
    targetNewVerifiedListings: 400,
    targetClaimedProfiles: 60,
    targetActiveJobs: 40,
    unlockCriteria: "Long-term national footprint stage.",
  },
] as const;

export interface FiveYearRoadmapStage {
  year: "Year 1" | "Year 2" | "Year 3" | "Year 4" | "Year 5";
  headline: string;
  northStarMetric: string;
  verifiedActiveListingsTarget: string;
  claimedProfilesTarget: string;
  activeJobsAndWorkersTarget: string;
  aliOperatingFocus: string;
  outbackFencingSynergy: string;
}

export const FIVE_YEAR_HYPERGROWTH_ROADMAP: readonly FiveYearRoadmapStage[] = [
  {
    year: "Year 1",
    headline: "Central West NSW Quality Foundation & Regional NSW Corridor Expansion",
    northStarMetric: "Responsive local businesses, fast enquiry routing & verified town coverage",
    verifiedActiveListingsTarget: "Build from verified Central West base across NSW corridors",
    claimedProfilesTarget: "Owner-claimed profiles with confirmed availability & direct contacts",
    activeJobsAndWorkersTarget: "Genuine employer-confirmed vacancies & ticketed worker posts",
    aliOperatingFocus:
      "Maintain <24h enquiry SLA, clean up duplicate/misclassified records, add 5–8 verified businesses per shift in thin categories, and log 6–10 quality 1-to-1 claim/availability touches per shift.",
    outbackFencingSynergy:
      "Hand warm fencing material & Clip Gun enquiries to Daryl while keeping directory inclusion 100% free.",
  },
  {
    year: "Year 2",
    headline: "Repeat Liquidity, Availability Freshness & Interstate Corridors (VIC / QLD)",
    northStarMetric: "High enquiry response rate & 45-day availability confirmation cadence",
    verifiedActiveListingsTarget: "Expand across VIC and QLD rural hubs as readiness gates pass",
    claimedProfilesTarget: "Self-managing contractors updating booking windows each season",
    activeJobsAndWorkersTarget: "Seasonal harvest, shearing, fencing & trucking workforce liquidity",
    aliOperatingFocus:
      "Seasonal availability check-ins, completed-work review invitations after real dealings, and regional community pack distribution.",
    outbackFencingSynergy:
      "Repeat trade relationships with fencing contractors for C24 clips, 18V Clip Guns, mesh, and pickets.",
  },
  {
    year: "Year 3",
    headline: "Trusted Multi-State Rural Services, Freight Backload & Work Network",
    northStarMetric: "Direct farmer-to-contractor outcomes & verified completed-work reviews",
    verifiedActiveListingsTarget: "Comprehensive coverage across NSW, VIC, QLD, SA & WA",
    claimedProfilesTarget: "Majority of active directory profiles owner-confirmed",
    activeJobsAndWorkersTarget: "Year-round station, contracting & transport work board",
    aliOperatingFocus:
      "Inbound claim/review moderation, regional trade partnerships, and freight backload corridor coordination.",
    outbackFencingSynergy:
      "Reliable interstate freight backload network and trade awareness.",
  },
  {
    year: "Year 4",
    headline: "National Farm Maintenance, Contracting & Workforce Hub",
    northStarMetric: "High repeat usage by properties, contractors & rural carriers",
    verifiedActiveListingsTarget: "Full national rural postcode coverage across all 4 pillars",
    claimedProfilesTarget: "High owner-managed availability & verified insurance currency",
    activeJobsAndWorkersTarget: "Established national rural work & skills board",
    aliOperatingFocus:
      "Multi-trade project coordination, pastoral company onboarding, and automated freshness audits.",
    outbackFencingSynergy:
      "Whole-property fencing & steel quotes supported by trusted regional installers.",
  },
  {
    year: "Year 5",
    headline: "Long-Term Ambition: Rural Australia's Essential Free Community Hub",
    northStarMetric: "Sustainable organic community utility & repeat rural connections",
    verifiedActiveListingsTarget: "National verified directory with continuous freshness checks",
    claimedProfilesTarget: "Owner-confirmed businesses across every Australian agricultural region",
    activeJobsAndWorkersTarget: "Trusted national rural jobs & available-operators board",
    aliOperatingFocus:
      "Lead community operations, quality standards, and partner networks.",
    outbackFencingSynergy:
      "Supports long-term Outback Fencing & Steel Supplies brand trust and trade demand.",
  },
] as const;

// ---------------------------------------------------------------------------
// Section 2 & 8: Honest Staff Activity & Coaching Summary (No Gamified /100 Score)
// ---------------------------------------------------------------------------

export interface AliLiveTelemetryInput {
  aliListingsAddedToday?: number;
  aliListingsAddedThisWeek?: number;
  aliOutreachTouchesToday?: number;
  aliOutreachTouchesThisWeek?: number;
  aliAttributedAccountFound?: boolean;
  listingsAddedLast24h: number;
  listingsAddedLast7d: number;
  nonFencingAddedLast7d: number;
  outreachEventsLast24h: number;
  outreachEventsLast7d: number;
  siteSelfServiceClaimsLast7d?: number;
  activeJobsCount: number;
  quarantinedScrapedJobRecordsCount?: number;
  unansweredEnquiriesOver24h: number;
  pendingClaimsCount: number;
  centralWestFencingCount: number;
  totalNonFencingServiceCount: number;
  totalFreightCount: number;
}

export interface AliCoachingFeedbackReport {
  overallPaceStatus: "ON_TRACK" | "NEEDS_DAILY_CHECKIN" | "SLA_URGENT_FIRST";
  headlineVerdict: string;
  attributionNotice: string;
  winsSummary: string[];
  gapsToFixToday: string[];
  nextThreeDirectivesForAli: string[];
  copyPasteFeedbackForJoshToSendAli: string;
}

/**
 * Generates an honest, evidence-based operational summary separating Ali's
 * attributed in-app actions from whole-site activity and customer self-service claims.
 */
export function evaluateAliPerformanceAndFeedback(
  input: AliLiveTelemetryInput
): AliCoachingFeedbackReport {
  const t = ALI_TRIAL_TARGETS;

  const aliListingsWeek = input.aliListingsAddedThisWeek ?? 0;
  const aliOutreachWeek = input.aliOutreachTouchesThisWeek ?? 0;
  const aliListingsToday = input.aliListingsAddedToday ?? 0;
  const aliOutreachToday = input.aliOutreachTouchesToday ?? 0;

  let overallPaceStatus: AliCoachingFeedbackReport["overallPaceStatus"] =
    "NEEDS_DAILY_CHECKIN";
  if (input.unansweredEnquiriesOver24h > 0) {
    overallPaceStatus = "SLA_URGENT_FIRST";
  } else if (
    aliListingsToday >= t.dailyVerifiedAdditionsRange[0] &&
    aliOutreachToday >= t.dailyQualityOutreachRange[0]
  ) {
    overallPaceStatus = "ON_TRACK";
  }

  const attributionNotice =
    aliListingsWeek === 0 && aliOutreachWeek === 0
      ? "No listing additions or outbound outreach touches are currently recorded under Ali's user account in this window. This indicates missing in-app logs or work not yet entered under Ali's login — it is not proof that zero work occurred outside the system."
      : `Attributed to Ali's account this week (Australia/Sydney): ${aliListingsWeek} verified listing addition(s) and ${aliOutreachWeek} outbound outreach touch(es). Whole-site activity is shown separately.`;

  const winsSummary: string[] = [];
  const gapsToFixToday: string[] = [];
  const nextThreeDirectivesForAli: string[] = [];

  if (input.unansweredEnquiriesOver24h === 0) {
    winsSummary.push("Enquiry inbox SLA is clear (0 farmer enquiries waiting >24 hours).");
  } else {
    gapsToFixToday.push(
      `${input.unansweredEnquiriesOver24h} farmer enquiry(s) waiting >24h — respond or forward these first.`
    );
    nextThreeDirectivesForAli.push(
      `1. RESPOND NOW: Open /dashboard/admin/enquiries and forward or answer the ${input.unansweredEnquiriesOver24h} waiting enquiry(s).`
    );
  }

  if (aliListingsToday >= t.dailyVerifiedAdditionsRange[0]) {
    winsSummary.push(
      `Ali logged ${aliListingsToday} verified business addition(s) today (trial target: ${t.dailyVerifiedAdditionsRange[0]}–${t.dailyVerifiedAdditionsRange[1]}/shift).`
    );
  } else {
    gapsToFixToday.push(
      `Ali attributed additions today: ${aliListingsToday} (trial target: ${t.dailyVerifiedAdditionsRange[0]}–${t.dailyVerifiedAdditionsRange[1]} verified businesses/shift). Whole-site additions (last 7d): ${input.listingsAddedLast7d}.`
    );
  }

  if (aliOutreachToday >= t.dailyQualityOutreachRange[0]) {
    winsSummary.push(
      `Ali logged ${aliOutreachToday} outbound outreach touch(es) today (trial target: ${t.dailyQualityOutreachRange[0]}–${t.dailyQualityOutreachRange[1]}/shift).`
    );
  } else {
    gapsToFixToday.push(
      `Ali attributed outbound touches today: ${aliOutreachToday} (trial target: ${t.dailyQualityOutreachRange[0]}–${t.dailyQualityOutreachRange[1]} quality touches/shift). Note: self-service profile claims (${input.siteSelfServiceClaimsLast7d ?? 0} this week) are counted as outcomes, not outbound messages.`
    );
  }

  if (input.activeJobsCount === 0) {
    gapsToFixToday.push(
      `0 confirmed active job vacancies on /jobs (${input.quarantinedScrapedJobRecordsCount ?? 4} unconfirmed scraped employer records are held in the review queue until a real role is confirmed).`
    );
  }

  if (nextThreeDirectivesForAli.length < 3) {
    nextThreeDirectivesForAli.push(
      `${nextThreeDirectivesForAli.length + 1}. DIRECTORY HYGIENE (5–8 records): Check the Duplicate & Job Hygiene review table on /dashboard/admin/hub-queue (Strathaven, R&L Harvey, Sunset Fencing, Terry Richey, Timberwood, and the 4 employer job records) and log official website notes.`
    );
  }
  if (nextThreeDirectivesForAli.length < 3) {
    nextThreeDirectivesForAli.push(
      `${nextThreeDirectivesForAli.length + 1}. VERIFIED ADDITIONS (5–8 businesses): Add 5–8 verified non-fencing businesses in Central West NSW (mechanics, bore/water, electrical, plumbing, welders, freight) via /dashboard/directory/add with official source URLs.`
    );
  }
  if (nextThreeDirectivesForAli.length < 3) {
    nextThreeDirectivesForAli.push(
      `${nextThreeDirectivesForAli.length + 1}. QUALITY OUTREACH (6–10 touches): Send 6–10 personalised 1-to-1 claim/availability invites in /dashboard/admin/contractor-outreach while signed into your staff account so each action is attributed accurately.`
    );
  }

  const headlineVerdict =
    overallPaceStatus === "SLA_URGENT_FIRST"
      ? `Action needed first: ${input.unansweredEnquiriesOver24h} overdue enquiry(s) waiting >24h.`
      : overallPaceStatus === "ON_TRACK"
        ? `Today's shift trial targets met (${aliListingsToday} additions, ${aliOutreachToday} outreach touches logged by Ali).`
        : `Daily shift check-in: ${aliListingsToday} attributed additions and ${aliOutreachToday} attributed outbound touches logged by Ali today (trial target: 16–25 well-handled items/shift).`;

  const copyPasteFeedbackForJoshToSendAli = [
    `Hi Ali — here is your focused shift plan for Outback Connections today:`,
    ``,
    `1. Enquiries & open quotes first: Check /dashboard/admin/daily-report and /dashboard/admin/enquiries so any farmer enquiry on a listing the owner hasn't claimed is forwarded promptly (and hand any warm Outback Fencing material requests to Daryl).`,
    `2. Check & clean 5–8 existing records: Review the duplicate contractor pairs (Strathaven, R&L Harvey, Sunset Fencing, Terry Richey, Timberwood) and the 4 unconfirmed employer records in the Job Review Queue. Confirm their official websites and log notes before we merge or archive anything.`,
    `3. Add 5–8 verified Central West businesses (plus 1–2 genuine jobs if confirmed): Focus on thin categories in Orange, Bathurst, Dubbo, Parkes, Forbes, Cowra and Mudgee (mobile diesel mechanics, bore/water, rural electrical/plumbing, mobile welding, freight carriers) via /dashboard/directory/add with a real official website URL.`,
    `4. Log 6–10 quality 1-to-1 outreach touches: Use /dashboard/admin/contractor-outreach while signed in under your own account to invite verified businesses to claim their free profile or confirm their current booking availability.`,
    ``,
    `Treat these numbers (roughly 16–25 well-handled items per shift) as our Week 1 capacity trial — log each action in the workspace as you go and let me know which tasks take longest or if anything blocks you.`,
  ].join("\n");

  return {
    overallPaceStatus,
    headlineVerdict,
    attributionNotice,
    winsSummary,
    gapsToFixToday,
    nextThreeDirectivesForAli,
    copyPasteFeedbackForJoshToSendAli,
  };
}

export const CENTRAL_WEST_PROMOTION_PACK = {
  packId: "central-west-fencing-and-rural-services-2026-10",
  title: "Central West NSW Rural Fencing, Earthworks & Property Services Directory Pack",
  targetRegion: "Orange (2800), Bathurst (2795), Dubbo (2830), Parkes (2870), Forbes (2871), Cowra (2794), Mudgee (2850)",
  landingUrlWithUtm:
    "https://outbackconnections.com.au/services/fencing-contractor?state=NSW&utm_source=facebook&utm_medium=ali_community_pack&utm_campaign=central_west_hub",
  claimAndPostUrlWithUtm:
    "https://outbackconnections.com.au/post?utm_source=facebook&utm_medium=ali_community_pack&utm_campaign=central_west_hub",
  communityGroupDraftCopy: `G'day everyone — we've put together a free local directory of rural fencing contractors, earthmovers, mobile diesel mechanics, bore/water specialists, and livestock/hay carriers working across the Central West (Orange, Bathurst, Dubbo, Molong, Parkes, Forbes, Cowra & Mudgee).

• Looking for someone to quote a boundary/exclusion fence, dam job, or paddock breakdown? Browse local operators by town and postcode (free, no account needed):
https://outbackconnections.com.au/services?state=NSW&utm_source=facebook&utm_medium=ali_community_pack&utm_campaign=central_west_hub

• Run a rural contracting business, truck, or looking for station/fencing work? Check if your business is already listed to claim your free profile, or add your services/skills for free:
https://outbackconnections.com.au/post?utm_source=facebook&utm_medium=ali_community_pack&utm_campaign=central_west_hub

(Run by Josh & the team at Outback Fencing & Steel Supplies in Orange NSW — listings and enquiries are 100% free with zero commission.)`,
  contractorDirectInviteSnippet: `G'day [Name], Ali here from Outback Connections in Orange NSW. We've listed [Business Name] in our free Central West rural services directory so local landholders around [Town] can find your work and request quotes directly. You can check or claim your free profile anytime here: [Claim URL] — let me know if you'd like any service areas or specialties updated.`,
} as const;

/**
 * Ali is identified by her own profile name, as a whole word ("Ali",
 * "Ali Smith"). Staff or contributor permissions are not identity: another
 * staff member's additions and outreach stay in the other-staff bucket, and
 * a name that merely contains the letters (Natalie, Kalinda) is not Ali.
 */
export function isAliProfile(profile: {
  display_name?: string | null;
  trading_name?: string | null;
}): boolean {
  const name = `${profile.display_name ?? ""} ${profile.trading_name ?? ""}`;
  return /(^|[^a-z])ali([^a-z]|$)/i.test(name);
}
