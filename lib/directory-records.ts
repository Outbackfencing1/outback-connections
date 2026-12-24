// lib/directory-records.ts
// ONE definition of "a staff-entered directory entry": validation + the
// ImportRecord it becomes. Used by the quick-add server action, the CSV
// loader on the bulk import page, and the tests. Pure: no server imports.
import {
  buildSearchUrl,
  directoryExternalId,
  isSourcePlatform,
  SOURCE_PLATFORM_OPTIONS,
  type SourcePlatform,
  type SourceUrlKind,
} from "./source-platforms";
import { isRuralPostcode } from "./rural-postcodes";

export const DIRECTORY_VERTICALS = ["service", "job", "freight"] as const;
export type DirectoryVertical = (typeof DIRECTORY_VERTICALS)[number];
export const AU_STATES = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT"] as const;

/** Raw input, as strings (form fields or CSV cells). Empty string = not given. */
export type DirectoryEntryInput = {
  name: string;
  vertical: string;
  category_slug?: string;
  postcode: string;
  suburb?: string;
  state?: string;
  /** Optional verified rural postcode(s) serviced when a provider's office is in a metro area or covers multiple towns. */
  service_postcode?: string;
  service_suburb?: string;
  platform: string;
  source_url?: string;
  website?: string;
  phone?: string;
  email?: string;
  notes?: string;
};

export type DirectoryImportRecord = {
  vertical: DirectoryVertical;
  source_platform: SourcePlatform;
  source_external_id: string;
  source_url: string;
  name: string;
  postcode: string;
  category_slug: string | null;
  suburb: string | null;
  state: string | null;
  website: string | null;
  raw_payload: Record<string, unknown>;
};

export type BuildResult =
  | { ok: true; record: DirectoryImportRecord; urlKind: SourceUrlKind }
  | { ok: false; errors: Record<string, string> };

const PLATFORM_ALIASES: Record<string, SourcePlatform> = {
  facebook: "facebook",
  fb: "facebook",
  "facebook page": "facebook",
  yellow_pages: "yellow_pages",
  "yellow pages": "yellow_pages",
  "public directory": "yellow_pages",
  "yellow pages / public directory": "yellow_pages",
  yellowpages: "yellow_pages",
  yp: "yellow_pages",
  truelocal: "truelocal",
  "true local": "truelocal",
  google_maps: "google_maps",
  "google maps": "google_maps",
  google: "google_maps",
  maps: "google_maps",
  official_website: "official_website",
  "official website": "official_website",
  "the business's own website": "official_website",
  website: "official_website",
  "own website": "official_website",
  site: "official_website",
  web: "web",
  online: "web",
  other: "web",
  internet: "web",
  "somewhere else online": "web",
  "supplier directory": "web",
  "installer directory": "web",
  rotech: "web",
  westonfence: "web",
};

const NON_RURAL_FENCING_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bpool\s+fenc/i, label: "pool fencing" },
  { pattern: /\bglass\s+fenc/i, label: "glass fencing" },
  { pattern: /\bcolorbond\s+only\b/i, label: "residential Colorbond-only fencing" },
  { pattern: /\bhandrail/i, label: "handrails" },
  { pattern: /\bbalustrade/i, label: "balustrades" },
  { pattern: /\btemp(orary)?\s+(fenc|barricade|hire)/i, label: "temporary event/site fencing or barricades" },
  { pattern: /\bbarricade/i, label: "barricades" },
];

const CATEGORY_KEYWORD_SUGGESTIONS: Array<{ pattern: RegExp; slug: string; label: string }> = [
  { pattern: /\b(bore|windmill|water\s+pump|drilling|irrigation\s+pump)\b/i, slug: "water-bores", label: "Bore / pump / water" },
  { pattern: /\b(diesel\s+mechanic|mobile\s+mechanic|heavy\s+vehicle\s+mechanic)\b/i, slug: "mechanic", label: "Mobile diesel mechanic" },
  { pattern: /\b(tractor\s+repair|header\s+repair|ag\s+machinery\s+repair|machinery\s+service)\b/i, slug: "machinery-repair", label: "Agricultural machinery repair" },
  { pattern: /\b(plumber|plumbing|septic|water\s+tank\s+plumb)\b/i, slug: "rural-plumber", label: "Rural plumbing" },
  { pattern: /\b(electrician|electrical|solar\s+pump\s+elec)\b/i, slug: "rural-electrician", label: "Rural electrical" },
  { pattern: /\b(shearing|crutching|wool\s+class)\b/i, slug: "shearing-crutching", label: "Shearing & crutching" },
  { pattern: /\b(earthmov|dam\s+sinking|dozer|grader|excavation|clearing)\b/i, slug: "earthworks", label: "Earthworks (dams, roads, clearing)" },
  { pattern: /\b(spraying|boom\s+spray|broadacre\s+crop|seeding|windrowing)\b/i, slug: "contract-cropping", label: "Contract cropping & harvesting" },
  { pattern: /\b(livestock\s+carrier|cattle\s+transport|sheep\s+transport|stock\s+crate)\b/i, slug: "livestock-carriers", label: "Livestock carriers" },
];

export type HubCandidateAssessment = {
  /** Decision 1: Does the entry belong in the rural hub and its particular category? */
  hubBelongs: boolean;
  suggestedCategorySlug: string | null;
  categoryWarning: string | null;
  /** Decision 2: Is its evidence sufficient for publication in the correct source/ownership state? */
  evidenceSufficient: boolean;
  missingEvidence: string[];
  /** Decision 3: Separate, optional Outback product opportunity (never required for hub inclusion). */
  productOpportunity: "fencing_trade" | "rural_store_supply" | "none";
};

/**
 * Evaluates a candidate using the three independent audit decisions:
 * 1. Does it belong in the rural hub and its category?
 * 2. Is its evidence sufficient for publication?
 * 3. Is there a separate Outback product opportunity? (A "none" here never rejects a valid hub listing.)
 */
export function classifyRuralHubCandidate(input: {
  name: string;
  vertical?: string | null;
  categorySlug?: string | null;
  postcode?: string | null;
  servicePostcode?: string | null;
  state?: string | null;
  platform?: string | null;
  sourceUrl?: string | null;
  notes?: string | null;
}): HubCandidateAssessment {
  const name = (input.name ?? "").trim();
  const notes = (input.notes ?? "").trim();
  const cat = (input.categorySlug ?? "").trim().toLowerCase();
  const hay = `${name} ${notes}`;

  let suggestedCategorySlug: string | null = cat || null;
  for (const rule of CATEGORY_KEYWORD_SUGGESTIONS) {
    if (rule.pattern.test(hay)) {
      suggestedCategorySlug = rule.slug;
      break;
    }
  }

  const fencingMismatch = detectNonRuralFencingWarning(name, notes, cat || "fencing-contractor");
  const categoryWarning =
    fencingMismatch ||
    (cat === "fencing-contractor" &&
    suggestedCategorySlug &&
    suggestedCategorySlug !== "fencing-contractor"
      ? `"${name}" looks like ${suggestedCategorySlug} rather than fencing-contractor.`
      : null);

  const hubBelongs = !fencingMismatch && name.length >= 2;

  const missingEvidence: string[] = [];
  if (name.length < 2) missingEvidence.push("business_name");
  const pc = (input.postcode ?? "").trim();
  const spc = (input.servicePostcode ?? "").trim();
  const st = (input.state ?? "NSW").trim().toUpperCase();
  if (!isRuralPostcode(pc, st) && !isRuralPostcode(spc, st)) {
    missingEvidence.push("verified_rural_postcode_or_service_area");
  }
  const normPlat = normalisePlatform(input.platform);
  if (!normPlat) {
    missingEvidence.push("approved_source_platform");
  }

  const effectiveCat = cat || suggestedCategorySlug || "";
  const productOpportunity: HubCandidateAssessment["productOpportunity"] =
    effectiveCat === "fencing-contractor" || effectiveCat === "fencing-labour"
      ? "fencing_trade"
      : effectiveCat === "rural-supplies"
        ? "rural_store_supply"
        : "none";

  return {
    hubBelongs,
    suggestedCategorySlug,
    categoryWarning,
    evidenceSufficient: hubBelongs && missingEvidence.length === 0,
    missingEvidence,
    productOpportunity,
  };
}

/**
 * Flags obvious suburban / non-rural fencing businesses (pool fencing, handrails,
 * temporary barricades) before they are added under rural fencing contractors.
 */
export function detectNonRuralFencingWarning(
  name: string,
  notes?: string | null,
  categorySlug?: string | null
): string | null {
  const cat = (categorySlug ?? "fencing-contractor").trim().toLowerCase();
  if (cat && cat !== "fencing-contractor") return null;
  const hay = `${name} ${notes ?? ""}`;
  for (const item of NON_RURAL_FENCING_PATTERNS) {
    if (item.pattern.test(hay)) {
      return `Heads up: "${name}" mentions ${item.label}. Only use fencing-contractor for genuine rural, farm, stock, exclusion, or acreage fencing.`;
    }
  }
  return null;
}

/** Accepts the platform value, its label, or common shorthand. */
export function normalisePlatform(v: string | undefined | null): SourcePlatform | null {
  const key = (v ?? "").trim().toLowerCase();
  if (!key) return null;
  if (isSourcePlatform(key)) return key;
  return PLATFORM_ALIASES[key] ?? null;
}

function isHttpUrl(v: string): boolean {
  return /^https?:[/][/][^ ]+$/i.test(v);
}

const t = (v: string | undefined | null): string => (v ?? "").trim();

export function buildDirectoryRecord(
  input: DirectoryEntryInput,
  meta: { enteredBy: string; enteredVia: string; enteredAt?: string }
): BuildResult {
  const errors: Record<string, string> = {};
  const name = t(input.name);
  const vertical = t(input.vertical).toLowerCase() as DirectoryVertical;
  const categorySlug = t(input.category_slug);
  const postcodeInput = t(input.postcode);
  const suburbInput = t(input.suburb);
  const servicePostcode = t(input.service_postcode);
  const serviceSuburb = t(input.service_suburb);
  const state = t(input.state).toUpperCase();
  const effectiveState = state || "NSW";
  const platform = normalisePlatform(input.platform);
  const url = t(input.source_url);
  const website = t(input.website);
  const phone = t(input.phone);
  const email = t(input.email);
  const notesInput = t(input.notes);

  let postcode = postcodeInput;
  let suburb = suburbInput;
  let usedServiceAreaOverride = false;

  if (name.length < 2 || name.length > 120) errors.name = "Business name: 2 to 120 characters.";
  if (!DIRECTORY_VERTICALS.includes(vertical)) errors.vertical = "Pick which directory it belongs in.";
  if (!/^[0-9]{4}$/.test(postcodeInput)) {
    errors.postcode = "Postcode: 4 digits.";
  } else if (!isRuralPostcode(postcodeInput, effectiveState)) {
    if (servicePostcode) {
      if (!/^[0-9]{4}$/.test(servicePostcode)) {
        errors.service_postcode = "Primary rural service postcode: 4 digits.";
      } else if (!isRuralPostcode(servicePostcode, effectiveState)) {
        errors.service_postcode =
          "Primary rural service postcode must be a regional/rural postcode (not metro).";
      } else {
        postcode = servicePostcode;
        suburb = serviceSuburb || suburbInput;
        usedServiceAreaOverride = true;
      }
    } else {
      errors.postcode =
        "Metro postcode excluded — rural and regional postcodes only. If this business is based in a metro area but genuinely services rural properties, enter their verified Primary Rural Service Postcode below (office address stays preserved separately).";
    }
  } else if (servicePostcode) {
    if (!/^[0-9]{4}$/.test(servicePostcode)) {
      errors.service_postcode = "Primary rural service postcode: 4 digits.";
    } else if (!isRuralPostcode(servicePostcode, effectiveState)) {
      errors.service_postcode =
        "Primary rural service postcode must be a regional/rural postcode (not metro).";
    }
  }
  if (suburb.length > 80) errors.suburb = "Town or area: under 80 characters.";
  if (state && !(AU_STATES as readonly string[]).includes(state)) errors.state = "Pick a state.";
  if (!platform) errors.platform = "Tell us where you found it.";
  const opt = platform ? SOURCE_PLATFORM_OPTIONS.find((o) => o.value === platform) : undefined;
  if (url && !isHttpUrl(url)) errors.source_url = "Paste a full URL starting with http:// or https://.";
  if (opt?.needsUrl && !url) errors.source_url = `${opt.label}: paste the page URL.`;
  if (website && !isHttpUrl(website)) errors.website = "Website must start with http:// or https://.";
  if (email && !/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)) errors.email = "That email doesn't look right.";
  if (phone && !/^[0-9 ()+-]{6,20}$/.test(phone)) errors.phone = "Phone: digits, spaces and brackets only.";
  if (notesInput.length > 2000) errors.notes = "Notes: keep under 2000 characters.";
  if (Object.keys(errors).length > 0 || !platform) return { ok: false, errors };

  const notes = usedServiceAreaOverride
    ? [
        notesInput,
        `Base office postcode: ${postcodeInput}${suburbInput ? ` (${suburbInput})` : ""}; verified rural service area: ${postcode}${suburb ? ` (${suburb})` : ""}.`,
      ]
        .filter(Boolean)
        .join(" — ")
    : servicePostcode
      ? [
          notesInput,
          `Also services rural area: ${servicePostcode}${serviceSuburb ? ` (${serviceSuburb})` : ""}.`,
        ]
          .filter(Boolean)
          .join(" — ")
      : notesInput;

  const urlKind: SourceUrlKind = url ? "site" : "search";
  const sourceUrl = url || buildSearchUrl(platform, name, postcode, effectiveState);
  const site = website || (platform === "official_website" ? url : "");

  const record: DirectoryImportRecord = {
    vertical,
    source_platform: platform,
    source_external_id: directoryExternalId(platform, name, postcode),
    source_url: sourceUrl,
    name,
    postcode,
    category_slug: categorySlug || null,
    suburb: suburb || null,
    state: state || null,
    website: site || null,
    // Private. Phone/email never reach the public contact columns.
    // Office address and verified service areas are preserved separately.
    raw_payload: {
      type: categorySlug || null,
      phone: phone || null,
      email: email || null,
      notes: notes || null,
      office_postcode: postcodeInput,
      office_suburb: suburbInput || null,
      ...(usedServiceAreaOverride
        ? {
            service_postcode: postcode,
            service_suburb: serviceSuburb || null,
            service_area_postcodes: [postcode],
            location_basis: "service_area_verified_metro_office",
          }
        : servicePostcode
          ? {
              service_postcode: servicePostcode,
              service_suburb: serviceSuburb || null,
              service_area_postcodes: [postcodeInput, servicePostcode],
              location_basis: "rural_base_with_additional_service_area",
            }
          : {
              service_area_postcodes: [postcodeInput],
              location_basis: "rural_base_address",
            }),
      found_on: platform,
      source_url_kind: urlKind,
      entered_by: meta.enteredBy,
      entered_via: meta.enteredVia,
      entered_at: meta.enteredAt ?? new Date().toISOString(),
    },
  };
  return { ok: true, record, urlKind };
}

const COLUMN_ALIASES: Record<keyof DirectoryEntryInput, string[]> = {
  name: ["name", "business", "business_name", "company", "trading_name"],
  vertical: ["vertical", "directory", "type"],
  category_slug: ["category", "category_slug", "cat"],
  postcode: ["postcode", "post_code", "pc"],
  suburb: ["suburb", "town", "area", "locality", "town_area"],
  state: ["state"],
  service_postcode: ["service_postcode", "rural_postcode", "service_area_postcode", "primary_rural_postcode"],
  service_suburb: ["service_suburb", "rural_suburb", "service_town", "service_area"],
  platform: ["platform", "found_on", "source", "found", "source_platform", "where_found"],
  source_url: ["source_url", "url", "page_url", "link", "page", "listing_url"],
  website: ["website", "web", "site", "www"],
  phone: ["phone", "mobile", "tel", "telephone", "contact_phone"],
  email: ["email", "e_mail", "contact_email"],
  notes: ["notes", "note", "comments", "comment"],
};

/** Maps a spreadsheet row (snake_case headers) onto the entry input. */
export function csvRowToInput(row: Record<string, string>, defaults?: Partial<DirectoryEntryInput>): DirectoryEntryInput {
  const pick = (key: keyof DirectoryEntryInput): string => {
    for (const alias of COLUMN_ALIASES[key]) {
      const v = row[alias];
      if (v !== undefined && v !== "") return v;
    }
    return defaults?.[key] ?? "";
  };
  return {
    name: pick("name"),
    vertical: pick("vertical") || "service",
    category_slug: pick("category_slug"),
    postcode: pick("postcode"),
    suburb: pick("suburb"),
    state: pick("state"),
    service_postcode: pick("service_postcode"),
    service_suburb: pick("service_suburb"),
    platform: pick("platform"),
    source_url: pick("source_url"),
    website: pick("website"),
    phone: pick("phone"),
    email: pick("email"),
    notes: pick("notes"),
  };
}

const SYNTHETIC_SEARCH_URL_RE =
  /google\.com(?:\.au)?\/search|yellowpages\.com\.au\/search|truelocal\.com\.au\/search|facebook\.com\/search|google\.com\/maps\/search/i;

/**
 * Returns true only when `url` is a real http/https URL and NOT a synthetic
 * search-results URL. Missing or empty URLs return false.
 */
export function isVerifiedPublicSourceUrl(url: string | null | undefined): boolean {
  const clean = (url ?? "").trim();
  if (!clean || !isHttpUrl(clean)) return false;
  return !SYNTHETIC_SEARCH_URL_RE.test(clean);
}

/**
 * Normalises a business/listing title for same-postcode duplicate detection
 * (e.g. "R & L Harvey – Orange" and "R&L Harvey Contract Fencing" -> "rlharvey").
 */
export function normaliseBusinessDedupeName(
  rawName: string | null | undefined
): string {
  const lower = (rawName ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’']/g, "");
  const stripped = lower
    .replace(
      /\b(pty|ltd|limited|contracting|contractor|contractors|contract|fencing|fence|fencers|rural|services|service|co|company|group|nsw|vic|qld|sa|wa|tas|nt|act|orange|bathurst|dubbo|parkes|forbes|cowra|mudgee|wagga|tamworth|and)\b/g,
      " "
    )
    .replace(/[^a-z0-9]+/g, "")
    .trim();
  if (stripped.length >= 3) return stripped;
  return lower.replace(/[^a-z0-9]+/g, "").trim();
}

export function normaliseDedupePhone(
  rawPhone: string | null | undefined
): string | null {
  if (!rawPhone) return null;
  let digits = rawPhone.replace(/\D+/g, "");
  if (digits.startsWith("61") && digits.length >= 11) {
    digits = "0" + digits.slice(2);
  }
  return digits.length >= 8 ? digits : null;
}

export interface DedupeListingCandidate {
  id?: string | null;
  anonymised_id?: string | null;
  slug?: string | null;
  title: string;
  kind?: string | null;
  data_source?: string | null;
  postcode: string | null;
  state?: string | null;
  source_url?: string | null;
  website_url?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  user_id?: string | null;
  business_id?: string | null;
  business_claim_status?: string | null;
  created_at?: string | null;
  category?:
    | { slug?: string | null; label?: string | null }
    | Array<{ slug?: string | null; label?: string | null }>
    | null;
  business?:
    | {
        id?: string | null;
        claim_status?: string | null;
        claimed_by?: string | null;
        contact_phone?: string | null;
        contact_email?: string | null;
        website_url?: string | null;
        suburb?: string | null;
      }
    | Array<{
        id?: string | null;
        claim_status?: string | null;
        claimed_by?: string | null;
        contact_phone?: string | null;
        contact_email?: string | null;
        website_url?: string | null;
        suburb?: string | null;
      }>
    | null;
}

export interface DuplicateGroupPreview<T extends DedupeListingCandidate = DedupeListingCandidate> {
  groupKey: string;
  matchBasis: "same_phone_and_postcode" | "same_normalised_name_and_postcode" | "same_business_id";
  postcode: string;
  canonical: T;
  duplicates: T[];
  proposedAction: string;
  reversiblePlan: string;
}

function scoreCanonicalCandidate(row: DedupeListingCandidate): number {
  const biz = Array.isArray(row.business) ? row.business[0] ?? null : row.business ?? null;
  const claimStatus = row.business_claim_status ?? biz?.claim_status ?? null;
  let score = 0;
  if (row.user_id || biz?.claimed_by || claimStatus === "claimed" || claimStatus === "trusted") {
    score += 100;
  }
  const website = row.website_url || biz?.website_url || null;
  if (isVerifiedPublicSourceUrl(website)) score += 40;
  if (isVerifiedPublicSourceUrl(row.source_url)) score += 30;
  const phone = row.contact_phone || biz?.contact_phone || null;
  if (normaliseDedupePhone(phone)) score += 15;
  const email = row.contact_email || biz?.contact_email || null;
  if (email) score += 10;
  return score;
}

/**
 * Deterministically groups duplicate directory rows within the same category & postcode
 * (matching on business_id, normalised phone + postcode, or normalised trading name + postcode),
 * selects the strongest canonical record (owner-claimed > official website > verified source > phone),
 * and returns both the deduplicated list and a dry-run preview of duplicate groups.
 * Never mutates or deletes database records.
 */
export function deduplicateDirectoryListings<T extends DedupeListingCandidate>(
  inputRows: readonly T[]
): {
  uniqueListings: T[];
  duplicateGroups: DuplicateGroupPreview<T>[];
  rawListingCount: number;
  distinctBusinessCount: number;
} {
  // The same record can arrive twice when two queries overlap (the homepage feed).
  // That is one listing whatever its kind, so drop exact repeats first.
  const seenRecords = new Set<string>();
  const rows = inputRows.filter((r) => {
    const key = r.id ? `id:${r.id}` : r.slug ? `slug:${r.slug}` : null;
    if (!key) return true;
    if (seenRecords.has(key)) return false;
    seenRecords.add(key);
    return true;
  });

  const n = rows.length;
  if (n === 0) {
    return {
      uniqueListings: [],
      duplicateGroups: [],
      rawListingCount: 0,
      distinctBusinessCount: 0,
    };
  }

  const parent = Array.from({ length: n }, (_, i) => i);
  const matchReason = new Map<number, DuplicateGroupPreview["matchBasis"]>();

  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    let curr = i;
    while (curr !== root) {
      const nxt = parent[curr];
      parent[curr] = root;
      curr = nxt;
    }
    return root;
  };

  const union = (a: number, b: number, basis: DuplicateGroupPreview["matchBasis"]) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent[rb] = ra;
      if (!matchReason.has(ra)) matchReason.set(ra, basis);
    }
  };

  const byBizCat = new Map<string, number>();
  const byPhonePostcodeCat = new Map<string, number>();
  const byNamePostcodeCat = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const cat = Array.isArray(r.category) ? r.category[0] ?? null : r.category ?? null;
    const catKey = cat?.slug ?? r.kind ?? "any";
    const pc = (r.postcode ?? "").trim();
    const biz = Array.isArray(r.business) ? r.business[0] ?? null : r.business ?? null;
    const bizId = r.business_id ?? biz?.id ?? null;

    // An employer can have several genuine vacancies in one category. Same business, phone
    // or name is not evidence that two job ads are the same ad, so jobs are never merged.
    // The same goes for a seller with several things for sale.
    // So does a farmer asking for two different jobs to be done.
    if (r.kind === "job" || r.kind === "for_sale" || r.kind === "service_request") continue;
    // Freight holds both posted loads and imported transport operators. Two loads from one
    // person are two loads; only imported operator profiles can be duplicates.
    if (r.kind === "freight" && !["scraped", "imported"].includes(r.data_source ?? "")) continue;

    if (bizId) {
      const k = `${catKey}::biz::${bizId}`;
      const prev = byBizCat.get(k);
      if (prev !== undefined) union(prev, i, "same_business_id");
      else byBizCat.set(k, i);
    }

    const phone = normaliseDedupePhone(r.contact_phone || biz?.contact_phone || null);
    if (phone && pc) {
      const k = `${catKey}::phone::${pc}::${phone}`;
      const prev = byPhonePostcodeCat.get(k);
      if (prev !== undefined) union(prev, i, "same_phone_and_postcode");
      else byPhonePostcodeCat.set(k, i);
    }

    const normName = normaliseBusinessDedupeName(r.title);
    if (normName.length >= 3 && pc) {
      const k = `${catKey}::name::${pc}::${normName}`;
      const prev = byNamePostcodeCat.get(k);
      if (prev !== undefined) union(prev, i, "same_normalised_name_and_postcode");
      else byNamePostcodeCat.set(k, i);
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const arr = groups.get(root);
    if (arr) arr.push(i);
    else groups.set(root, [i]);
  }

  const uniqueListings: T[] = [];
  const duplicateGroups: DuplicateGroupPreview<T>[] = [];

  for (const [root, indices] of groups.entries()) {
    if (indices.length === 1) {
      uniqueListings.push(rows[indices[0]]);
      continue;
    }

    const sorted = [...indices].sort((ia, ib) => {
      const diff = scoreCanonicalCandidate(rows[ib]) - scoreCanonicalCandidate(rows[ia]);
      if (diff !== 0) return diff;
      return ia - ib;
    });

    const canonical = rows[sorted[0]];
    const duplicates = sorted.slice(1).map((idx) => rows[idx]);
    uniqueListings.push(canonical);

    const basis = matchReason.get(root) ?? "same_normalised_name_and_postcode";
    duplicateGroups.push({
      groupKey: `${canonical.postcode ?? "unknown"}:${normaliseBusinessDedupeName(canonical.title)}`,
      matchBasis: basis,
      postcode: canonical.postcode ?? "",
      canonical,
      duplicates,
      proposedAction: `Keep canonical '${canonical.title}' (${canonical.slug ?? canonical.id ?? "primary"}) and set canonical_listing_id on ${duplicates.length} duplicate row(s) (${duplicates.map((d) => d.slug ?? d.id ?? d.title).join(", ")}) for 301 redirect.`,
      reversiblePlan:
        "Non-destructive: set canonical_listing_id and canonical_business_id while preserving all claims, enquiries, outreach history, and listing_sources. Clear canonical_listing_id to restore immediately.",
    });
  }

  return {
    uniqueListings,
    duplicateGroups,
    rawListingCount: inputRows.length,
    distinctBusinessCount: uniqueListings.length,
  };
}
