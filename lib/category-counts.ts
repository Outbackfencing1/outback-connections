// lib/category-counts.ts
// THE live-listing counts for the whole site: home page stats, the pillar
// cards, the category dropdowns and chips on /services, /jobs, /sale and
// /freight, region pages and the noindex checks (lib/live-counts.ts reads
// this too). One cached fetch; every number is sliced from it, so the home
// page total is the sum of the boards, and each board's sidebar adds up to
// what the board lists.
//
// A board counts exactly what its page lists (BOARD_RULES):
//   services  kind service_offering | service_request, rural postcodes only
//             (the services pages filter with filterRuralRecords)
//   jobs      kind job        (/jobs lists by kind; no rural filter)
//   freight   kind freight    (/freight, same)
//   sale      kind for_sale   (/sale, same)
// A row counts on the board for its KIND, whatever its category's pillar.
// (Before 5 Dec 2026 the sidebars counted by category pillar, so a scraped
// job filed under a services category showed on /jobs but not in its count.)
//
// Pure counting (countBoards) is separate from fetching so it is unit tested.
import { unstable_cache } from "next/cache";
import { createAnonClient } from "./supabase/anon";
import { isRuralPostcode } from "./rural-postcodes";

export type Pillar = "services" | "jobs" | "freight" | "sale";
export type Board = Pillar;

export type CategoryCounts = Record<string, number>;

export type PillarStats = {
  total: number;
  categoriesUsed: number;
  byCategory: CategoryCounts;
  /** per listing kind on this board (services: offerings vs farmer requests) */
  byKind: Record<string, number>;
  /** distinct postcodes on this board */
  postcodes: number;
};

export type CountsByPillar = Record<Pillar, PillarStats>;

export type SiteCounts = CountsByPillar & {
  /** sum of the four boards: what the home page may call "listings" */
  total: number;
  /** service_offering rows on the services board: "contractors listed" */
  contractors: number;
  /** distinct postcodes of those contractors: "postcodes covered" */
  contractorPostcodes: number;
};

export const BOARD_RULES: Record<Board, { kinds: string[]; ruralOnly: boolean }> = {
  services: { kinds: ["service_offering", "service_request"], ruralOnly: true },
  jobs: { kinds: ["job"], ruralOnly: false },
  freight: { kinds: ["freight"], ruralOnly: false },
  sale: { kinds: ["for_sale"], ruralOnly: false },
};

/** Compact row kept in the cache: [kind, category_id, postcode, rural]. */
export type CountRow = [string, string | null, string, boolean];

export function boardForKind(kind: string): Board | null {
  for (const b of Object.keys(BOARD_RULES) as Board[]) if (BOARD_RULES[b].kinds.includes(kind)) return b;
  return null;
}

/** Does this row show on its board? (kind decides the board; services also needs a rural postcode) */
export function rowOnBoard(row: CountRow): Board | null {
  const b = boardForKind(row[0]);
  if (!b) return null;
  if (BOARD_RULES[b].ruralOnly && !row[3]) return null;
  return b;
}

export function countBoards(rows: CountRow[]): SiteCounts {
  const empty = (): PillarStats => ({ total: 0, categoriesUsed: 0, byCategory: {}, byKind: {}, postcodes: 0 });
  const out: CountsByPillar = { services: empty(), jobs: empty(), freight: empty(), sale: empty() };
  const pcs: Record<Board, Set<string>> = { services: new Set(), jobs: new Set(), freight: new Set(), sale: new Set() };
  const contractorPcs = new Set<string>();
  let contractors = 0;
  for (const row of rows) {
    const b = rowOnBoard(row);
    if (!b) continue;
    const s = out[b];
    s.total += 1;
    s.byKind[row[0]] = (s.byKind[row[0]] ?? 0) + 1;
    if (row[1]) s.byCategory[row[1]] = (s.byCategory[row[1]] ?? 0) + 1;
    pcs[b].add(row[2]);
    if (row[0] === "service_offering") {
      contractors += 1;
      contractorPcs.add(row[2]);
    }
  }
  for (const b of Object.keys(out) as Board[]) {
    out[b].categoriesUsed = Object.keys(out[b].byCategory).length;
    out[b].postcodes = pcs[b].size;
  }
  return {
    ...out,
    total: out.services.total + out.jobs.total + out.freight.total + out.sale.total,
    contractors,
    contractorPostcodes: contractorPcs.size,
  };
}

const PAGE = 1000; // PostgREST's default max rows per request
const MAX_PAGES = 50;

async function fetchRows(): Promise<CountRow[] | null> {
  const supabase = createAnonClient();
  const nowIso = new Date().toISOString();
  const rows: CountRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from("listings")
      .select("id, kind, category_id, postcode, state")
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .order("id")
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) {
      console.error("[counts] fetch failed:", error.message);
      return null;
    }
    for (const r of data ?? []) {
      rows.push([r.kind, r.category_id ?? null, r.postcode, isRuralPostcode(r.postcode, r.state)]);
    }
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** Cached 60s, shared by every page. null = the database couldn't be read. */
export const getCountRows = unstable_cache(fetchRows, ["site-count-rows-v2"], {
  revalidate: 60,
  tags: ["category-counts"],
});

export async function getSiteCounts(): Promise<SiteCounts> {
  return countBoards((await getCountRows()) ?? []);
}

/** Back-compat name used by the 404 page. */
export async function getCountsByPillar(): Promise<CountsByPillar> {
  return getSiteCounts();
}

export async function getCategoryCounts(board: Board): Promise<PillarStats> {
  return (await getSiteCounts())[board];
}

// ------------------------------------------------------------
// Tag counts: worker tickets on /jobs, commodity codes on /sale. Used to
// hide chips and dropdown options with nothing behind them.
// ------------------------------------------------------------

export type TagCounts = {
  /** job_details.tickets on live kind=job rows */
  tickets: Record<string, number>;
  /** sale_details.sub_category on live kind=for_sale rows */
  saleTypes: Record<string, number>;
};

export function tallyTags(
  jobRows: { tickets?: unknown }[],
  saleRows: { sub_category?: unknown }[]
): TagCounts {
  const tickets: Record<string, number> = {};
  for (const r of jobRows) {
    if (!Array.isArray(r.tickets)) continue;
    for (const t of new Set(r.tickets.filter((x): x is string => typeof x === "string"))) tickets[t] = (tickets[t] ?? 0) + 1;
  }
  const saleTypes: Record<string, number> = {};
  for (const r of saleRows) {
    if (typeof r.sub_category === "string" && r.sub_category) saleTypes[r.sub_category] = (saleTypes[r.sub_category] ?? 0) + 1;
  }
  return { tickets, saleTypes };
}

async function fetchTagCounts(): Promise<TagCounts> {
  const supabase = createAnonClient();
  const nowIso = new Date().toISOString();
  const [jobs, sale] = await Promise.all([
    supabase
      .from("job_details")
      .select("tickets, listing:listings!inner(status, expires_at, kind)")
      .eq("listing.status", "active")
      .eq("listing.kind", "job")
      .gt("listing.expires_at", nowIso)
      .limit(PAGE),
    supabase
      .from("sale_details")
      .select("sub_category, listing:listings!inner(status, expires_at, kind)")
      .eq("listing.status", "active")
      .eq("listing.kind", "for_sale")
      .gt("listing.expires_at", nowIso)
      .limit(PAGE),
  ]);
  if (jobs.error) console.error("[counts] ticket tally failed:", jobs.error.message);
  if (sale.error) console.error("[counts] sale type tally failed:", sale.error.message);
  return tallyTags(jobs.data ?? [], sale.data ?? []);
}

export const getTagCounts = unstable_cache(fetchTagCounts, ["site-tag-counts-v1"], {
  revalidate: 60,
  tags: ["category-counts"],
});

/**
 * Live rows matching a browse page's filter, from the same cache. Used for
 * noindex decisions and region pages. null on a database error, so a blip
 * never noindexes a real page.
 */
export async function countMatching(filter: {
  kinds: string[];
  categoryId?: string;
  postcodes?: string[];
}): Promise<number | null> {
  const pcs = await postcodesMatching(filter);
  return pcs === null ? null : pcs.length;
}

/**
 * The postcode of every live row matching the filter (one entry per row), from
 * the same cache: region chips built from this add up to countMatching().
 */
export async function postcodesMatching(filter: {
  kinds: string[];
  categoryId?: string;
  postcodes?: string[];
}): Promise<string[] | null> {
  const rows = await getCountRows();
  if (!rows) return null;
  return selectPostcodes(rows, filter);
}

export function selectPostcodes(
  rows: CountRow[],
  filter: { kinds: string[]; categoryId?: string; postcodes?: string[] }
): string[] {
  const pcs = filter.postcodes ? new Set(filter.postcodes) : null;
  const out: string[] = [];
  for (const row of rows) {
    if (!filter.kinds.includes(row[0])) continue;
    if (filter.categoryId && row[1] !== filter.categoryId) continue;
    if (pcs && !pcs.has(row[2])) continue;
    if (!rowOnBoard(row)) continue;
    out.push(row[2]);
  }
  return out;
}
