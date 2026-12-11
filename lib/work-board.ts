// lib/work-board.ts
// Pure helpers and taxonomy constants for the two-sided Rural Work & Skills Board
// (employers hiring vs. workers, drivers & machine operators listing their skills).
// No server imports so this module can be imported in both client and server components.

export const JOB_DIRECTIONS = ["hiring", "available_for_work"] as const;
export type JobDirection = (typeof JOB_DIRECTIONS)[number];

export const JOB_DIRECTION_LABELS: Record<JobDirection, string> = {
  hiring: "Hiring (Job available)",
  available_for_work: "Available for work (Worker / Operator)",
};

export const WORKER_TICKETS = [
  "mc_licence",
  "hc_licence",
  "hr_licence",
  "header_operator",
  "tractor_gps",
  "excavator_dozer",
  "telehandler_loader",
  "chemcert_spraying",
  "livestock_dogs",
  "fencing",
  "shearing_crutching",
  "welding_mechanic",
  "white_card",
  "own_ute_tools",
  "own_camp_accommodation",
] as const;

export type WorkerTicket = (typeof WORKER_TICKETS)[number];

export const WORKER_TICKET_LABELS: Record<WorkerTicket, string> = {
  mc_licence: "MC Truck Licence",
  hc_licence: "HC Truck Licence",
  hr_licence: "HR Truck Licence",
  header_operator: "Header / Harvester Operator",
  tractor_gps: "Tractor / Airseeder / GPS",
  excavator_dozer: "Excavator / Dozer / Grader",
  telehandler_loader: "Loader / Telehandler / Forklift",
  chemcert_spraying: "ChemCert / Spray Rig",
  livestock_dogs: "Livestock Handling / Working Dogs",
  fencing: "Rural Fencing",
  shearing_crutching: "Shearing / Crutching / Woolhandling",
  welding_mechanic: "Welding / Fabrication / Diesel Mechanic",
  white_card: "White Card",
  own_ute_tools: "Own Ute & Tools",
  own_camp_accommodation: "Self-Contained (Swag / Caravan)",
};

export const TRAVEL_RADII = [
  "postcode_only",
  "within_50km",
  "within_200km",
  "state_wide",
  "national",
] as const;

export type TravelRadius = (typeof TRAVEL_RADII)[number];

export const TRAVEL_RADIUS_LABELS: Record<TravelRadius, string> = {
  postcode_only: "Local area only",
  within_50km: "Within 50 km",
  within_200km: "Within 200 km",
  state_wide: "Anywhere in state",
  national: "Australia-wide",
};

const VALID_TICKET_SET = new Set<string>(WORKER_TICKETS);

/**
 * Safely parses worker tickets from FormData values, comma-separated strings,
 * or string arrays into a deduplicated array of known `WorkerTicket` slugs.
 */
export function parseWorkerTickets(input: unknown): WorkerTicket[] {
  const rawList: string[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") {
        for (const part of item.split(",")) {
          rawList.push(part.trim());
        }
      }
    }
  } else if (typeof input === "string" && input.trim() !== "") {
    for (const part of input.split(",")) {
      rawList.push(part.trim());
    }
  }

  const seen = new Set<WorkerTicket>();
  const out: WorkerTicket[] = [];
  for (const candidate of rawList) {
    if (VALID_TICKET_SET.has(candidate) && !seen.has(candidate as WorkerTicket)) {
      seen.add(candidate as WorkerTicket);
      out.push(candidate as WorkerTicket);
    }
  }
  return out;
}

export function ticketLabel(ticket: string): string {
  return WORKER_TICKET_LABELS[ticket as WorkerTicket] ?? ticket.replace(/_/g, " ");
}

export function travelRadiusLabel(radius: string | null | undefined): string | null {
  if (!radius) return null;
  return TRAVEL_RADIUS_LABELS[radius as TravelRadius] ?? radius.replace(/_/g, " ");
}

export function jobDirectionBadge(direction: string | null | undefined): {
  label: string;
  isWorker: boolean;
} {
  if (direction === "available_for_work") {
    return { label: "Available for work", isWorker: true };
  }
  return { label: "Hiring", isWorker: false };
}

export interface JobEligibilityCandidate {
  id?: string | null;
  slug?: string | null;
  title?: string | null;
  description?: string | null;
  kind?: string | null;
  status?: string | null;
  data_source?: string | null;
  source_platform?: string | null;
  source_url?: string | null;
  user_id?: string | null;
  postcode?: string | null;
  state?: string | null;
  metadata?: Record<string, unknown> | null;
  category?:
    | { slug?: string | null; label?: string | null; pillar?: string | null }
    | Array<{ slug?: string | null; label?: string | null; pillar?: string | null }>
    | null;
  business?:
    | { claim_status?: string | null; claimed_by?: string | null }
    | Array<{ claim_status?: string | null; claimed_by?: string | null }>
    | null;
  job_details?:
    | {
        direction?: string | null;
        work_type?: string | null;
        pay_type?: string | null;
        pay_amount?: number | null;
        start_date?: string | null;
        duration_text?: string | null;
        tickets?: string[] | null;
      }
    | Array<{
        direction?: string | null;
        work_type?: string | null;
        pay_type?: string | null;
        pay_amount?: number | null;
        start_date?: string | null;
        duration_text?: string | null;
        tickets?: string[] | null;
      }>
    | null;
}

export interface JobEligibilityEvaluation {
  eligibleAsVacancyOrWorkerPost: boolean;
  classification:
    | "confirmed_vacancy_or_worker_post"
    | "unconfirmed_scraped_employer_profile"
    | "category_pillar_mismatch"
    | "inactive_or_non_job";
  reason: string;
  recommendedReviewAction: string;
}

const GENERIC_DIRECTORY_TEMPLATE_RE =
  /operates as a local .* servicing .* Request a direct quote or claim this business profile|Connect directly with .* for rural property work, contracting, and local quotes/i;

/**
 * Single source of truth across homepage counts, /jobs browse, /jobs/[slug], and
 * admin dashboards for whether a `kind = 'job'` row is a genuine published vacancy /
 * worker availability post vs an unconfirmed scraped employer directory profile.
 */
export function evaluateJobListingEligibility(
  row: JobEligibilityCandidate
): JobEligibilityEvaluation {
  if (row.kind && row.kind !== "job") {
    return {
      eligibleAsVacancyOrWorkerPost: false,
      classification: "inactive_or_non_job",
      reason: `Listing kind is '${row.kind}', not 'job'.`,
      recommendedReviewAction: "Keep in its own vertical.",
    };
  }

  const cat = Array.isArray(row.category) ? row.category[0] ?? null : row.category ?? null;
  if (cat?.pillar && cat.pillar !== "jobs") {
    return {
      eligibleAsVacancyOrWorkerPost: false,
      classification: "category_pillar_mismatch",
      reason: `Linked category '${cat.slug ?? cat.label ?? "unknown"}' belongs to pillar '${cat.pillar}', not 'jobs'.`,
      recommendedReviewAction:
        "Reclassify listing kind from 'job' to 'service_offering' (preserving business & slug redirect) after owner review.",
    };
  }

  const jd = Array.isArray(row.job_details)
    ? row.job_details[0] ?? null
    : row.job_details ?? null;
  const biz = Array.isArray(row.business) ? row.business[0] ?? null : row.business ?? null;

  const isOwnerPostedOrClaimed = Boolean(
    row.user_id ||
      row.data_source === "manual" ||
      row.data_source === "first_party" ||
      row.data_source === "claimed" ||
      biz?.claim_status === "claimed" ||
      biz?.claim_status === "trusted" ||
      biz?.claimed_by
  );

  const hasSpecificVacancyDetails = Boolean(
    jd?.work_type ||
      jd?.pay_type ||
      (jd?.pay_amount !== null && jd?.pay_amount !== undefined) ||
      jd?.start_date ||
      jd?.duration_text ||
      (Array.isArray(jd?.tickets) && jd.tickets.length > 0)
  );

  const meta =
    row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const isDirectoryEntryFlag = meta.directory_entry === true;
  const isGoogleMapsScrape = row.source_platform === "google_maps";
  const hasGenericDirectoryDescription = GENERIC_DIRECTORY_TEMPLATE_RE.test(
    row.description ?? ""
  );

  if (
    row.data_source === "scraped" &&
    !isOwnerPostedOrClaimed &&
    (isDirectoryEntryFlag || isGoogleMapsScrape || hasGenericDirectoryDescription) &&
    !hasSpecificVacancyDetails
  ) {
    return {
      eligibleAsVacancyOrWorkerPost: false,
      classification: "unconfirmed_scraped_employer_profile",
      reason:
        "Unconfirmed scraped employer/business directory record with generic template text and no verified vacancy details (no work type, pay, start date, or employer job notice).",
      recommendedReviewAction:
        "Hold in Job Review Queue: verify whether employer has a current vacancy or reclassify to rural business/service directory without deleting history.",
    };
  }

  return {
    eligibleAsVacancyOrWorkerPost: true,
    classification: "confirmed_vacancy_or_worker_post",
    reason: "Eligible job vacancy or worker skill listing.",
    recommendedReviewAction: "Keep published on /jobs.",
  };
}

export function isEligiblePublishedJobListing(row: JobEligibilityCandidate): boolean {
  return evaluateJobListingEligibility(row).eligibleAsVacancyOrWorkerPost;
}

/**
 * AGENTS.md rule 4: JobPosting JSON-LD only on first-party job ads. Being eligible to list
 * as a vacancy is not provenance, so a scraped row never qualifies, even with vacancy details.
 */
export function canEmitJobPostingJsonLd(params: {
  dataSource: string | null | undefined;
  isWorkerProfile: boolean;
  eligibleAsVacancy: boolean;
}): boolean {
  return (
    params.dataSource !== "scraped" && !params.isWorkerProfile && params.eligibleAsVacancy
  );
}

export function formatJobRate(detail: {
  pay_type?: string | null;
  pay_amount?: number | null;
}): string | null {
  if (!detail.pay_type || detail.pay_type === "not_specified") return null;
  if (detail.pay_type === "negotiable" && (detail.pay_amount === null || detail.pay_amount === undefined)) {
    return "Rate negotiable";
  }
  if (detail.pay_amount !== null && detail.pay_amount !== undefined) {
    const num = Number(detail.pay_amount);
    if (Number.isFinite(num) && num > 0) {
      const formatted = num % 1 === 0
        ? `$${num.toLocaleString("en-AU")}`
        : `$${num.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      switch (detail.pay_type) {
        case "hourly":
          return `${formatted}/hr`;
        case "daily":
          return `${formatted}/day`;
        case "weekly":
          return `${formatted}/wk`;
        case "negotiable":
          return `${formatted} neg.`;
        default:
          return formatted;
      }
    }
  }
  return detail.pay_type.replace(/_/g, " ");
}
