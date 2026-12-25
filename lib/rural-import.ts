// lib/rural-import.ts
// The checked import for rural_businesses.csv (researched outside this repo).
// Pure: takes the file and what's already listed, and says what would happen to
// every row. Nothing is saved here. What passes goes to the same preview and
// import as any other file on /dashboard/admin/import.
import { csvToObjects } from "@/lib/csv";
import { buildDirectoryRecord, type DirectoryImportRecord } from "@/lib/directory-records";
import { nameKey } from "@/lib/directory-renewal";
import { parseAuLandline, parseAuMobile } from "@/lib/au-mobile";

export const RURAL_COLUMNS = [
  "trading_name", "legal_name", "abn", "abn_status", "category_slug", "proposed_category", "other_services", "suburb", "postcode", "state",
  "service_area", "phone", "phone_source_url", "website_url", "contact_page_url", "summary", "source_url", "source_name", "confidence", "checked_on",
] as const;

export type ListedBusiness = { name: string; postcode: string; website: string | null; abn: string | null };
export type Known = {
  /** Active categories, slug to pillar. */
  categories: ReadonlyMap<string, string>;
  listed: readonly ListedBusiness[];
};

export type RowResult = { row: number; name: string; why: string };
export type ImportPlan =
  | { ok: false; message: string }
  | {
      ok: true;
      rows: number;
      records: DirectoryImportRecord[];
      refused: RowResult[];
      duplicates: RowResult[];
      /** New businesses by category. */
      byCategory: [string, number][];
      /** Kinds the file says have no category of their own yet. */
      proposed: [string, number][];
    };

const EMAIL = /[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}/i;
/** Many unrelated businesses share these, so they never prove a match. */
const SHARED_HOSTS = /(^|\.)(facebook|instagram|linkedin|google|yellowpages|truelocal|localsearch|wixsite|weebly|squarespace|business\.site|wordpress|linktr)\./;
/** Sites the research was told not to collect from. */
const BANNED_SOURCES = /(^|\.)(facebook\.com|gumtree\.com\.au|seek\.com\.au|indeed\.com|linkedin\.com|auctionsplus\.com\.au|yellowpages\.com\.au|truelocal\.com\.au|hipages\.com\.au|oneflare\.com\.au)$|^(www\.|maps\.)?google\./;

export function siteKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return host.includes(".") && !SHARED_HOSTS.test(`${host}.`) ? host : null;
  } catch {
    return null;
  }
}

/** 11 digits that pass the ABN check sum, or null. */
export function abnKey(v: string | null | undefined): string | null {
  const d = (v ?? "").replace(/\s/g, "");
  if (!/^\d{11}$/.test(d)) return null;
  const sum = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19].reduce((t, w, i) => t + w * (Number(d[i]) - (i === 0 ? 1 : 0)), 0);
  return sum % 89 === 0 ? d : null;
}

const hostOf = (url: string): string | null => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
};
const count = (items: string[]): [string, number][] => {
  const n = new Map<string, number>();
  for (const i of items) n.set(i, (n.get(i) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/** Every row ends up in exactly one place: new, already listed, or refused. */
export function planRuralImport(csv: string, known: Known, file: string, now: string = new Date().toISOString()): ImportPlan {
  const rows = csvToObjects(csv.replace(/^\uFEFF/, ""));
  if (rows.length === 0) return { ok: false, message: "There's nothing in that file." };
  const missing = RURAL_COLUMNS.filter((c) => !(c in rows[0]));
  if (missing.length > 0) return { ok: false, message: `That file is missing ${missing.join(", ")}.` };

  const seen = new Map<string, string>();
  const remember = (keys: (string | null)[], where: string) => keys.forEach((k) => k && !seen.has(k) && seen.set(k, where));
  const keysOf = (b: ListedBusiness): (string | null)[] => {
    const site = siteKey(b.website);
    const abn = abnKey(b.abn);
    return [site && `site ${site}`, abn && `abn ${abn}`, nameKey(b.name, b.postcode)];
  };
  for (const b of known.listed) remember(keysOf(b), "already on the site");

  const records: DirectoryImportRecord[] = [];
  const refused: RowResult[] = [];
  const duplicates: RowResult[] = [];
  const proposed: string[] = [];
  rows.forEach((r, i) => {
    const row = i + 2;
    const get = (c: (typeof RURAL_COLUMNS)[number]) => (r[c] ?? "").trim();
    const name = get("trading_name");
    const no = (why: string) => refused.push({ row, name: name || "(no name)", why });
    if (Object.values(r).some((v) => EMAIL.test(v ?? ""))) return no("has an email address in it");
    const pillar = known.categories.get(get("category_slug"));
    if (pillar !== "services" && pillar !== "freight") return no(`unknown category "${get("category_slug")}"`);
    if (get("state").toUpperCase() !== "NSW") return no("not in NSW");
    if (get("abn") && !abnKey(get("abn"))) return no("the ABN isn't a real one");
    if (/cancel/i.test(get("abn_status"))) return no("the ABN is cancelled");
    if (!["high", "medium"].includes(get("confidence").toLowerCase())) return no("not sure enough: belongs in the review file");
    const source = hostOf(get("source_url"));
    if (!source) return no("no page to show where it came from");
    if (BANNED_SOURCES.test(source)) return no(`came from ${source}, which we don't collect from`);
    const phone = get("phone");
    if (phone && !parseAuMobile(phone) && !parseAuLandline(phone)) return no("the phone number isn't an Australian one");
    if (phone && !hostOf(get("phone_source_url"))) return no("has a phone number but no page it came from");

    const own = siteKey(get("website_url")) !== null && siteKey(get("website_url")) === siteKey(get("source_url"));
    const built = buildDirectoryRecord(
      {
        name,
        vertical: pillar === "freight" ? "freight" : "service",
        category_slug: get("category_slug"),
        postcode: get("postcode"),
        suburb: get("suburb"),
        state: get("state"),
        platform: own ? "official_website" : "web",
        source_url: get("source_url"),
        website: get("website_url"),
        phone,
        notes: get("summary"),
      },
      { enteredBy: "csv", enteredVia: `rural businesses file (${file})`, enteredAt: now }
    );
    if (!built.ok) return no(Object.values(built.errors)[0]);

    const keys = keysOf({ name, postcode: get("postcode"), website: get("website_url"), abn: get("abn") });
    const hit = keys.find((k) => k && seen.has(k));
    if (hit) {
      duplicates.push({ row, name, why: `${seen.get(hit)} (${hit.startsWith("site ") ? "same website" : hit.startsWith("abn ") ? "same ABN" : "same name and postcode"})` });
      return;
    }
    remember(keys, `row ${row} of this file`);
    // Kept privately with the record: where each fact came from.
    Object.assign(built.record.raw_payload, {
      legal_name: get("legal_name") || null,
      abn: abnKey(get("abn")),
      proposed_category: get("proposed_category") || null,
      other_services: get("other_services") || null,
      service_area: get("service_area") || null,
      phone_source_url: get("phone_source_url") || null,
      contact_page_url: get("contact_page_url") || null,
      source_name: get("source_name") || null,
      confidence: get("confidence").toLowerCase(),
      checked_on: get("checked_on") || null,
    });
    records.push(built.record);
    if (get("proposed_category")) proposed.push(get("proposed_category").toLowerCase());
  });
  return { ok: true, rows: rows.length, records, refused, duplicates, byCategory: count(records.map((r) => r.category_slug!)), proposed: count(proposed) };
}
