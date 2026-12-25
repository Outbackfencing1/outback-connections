// In-memory tables behind the fake Supabase: enough of PostgREST (filters,
// embeds, counts, upserts) for the fencing screens to run end to end.
// LOCAL ONLY. Every person, business and number is made up; the mobiles are
// ACMA's reserved-for-fiction numbers.
import { randomUUID } from "node:crypto";

const DAY = 86_400_000;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();

// A contact the public must never see: it sits on a listing and business nobody
// has claimed, the way the live database held them before the trust_4 draft.
export const PRIVATE = { phone: "0499 111 222", email: "private-fixture@example.test" };
const PRIVATE_CONTACT = { contact_phone: PRIVATE.phone, contact_email: PRIVATE.email };

// Browse-card fixtures: long names and every claim state ListingCard draws.
const card = (n, title, extra) => ({
  id: `c0000000-0000-4000-8000-00000000000${n}`,
  anonymised_id: `a${n}`,
  slug: `fixture-${n}`,
  kind: "service_offering",
  title,
  description: "Fixture listing for layout checks. Fencing, yards and gates across the district. Not a real business.",
  postcode: "2546",
  state: "NSW",
  status: "active",
  category_id: 1,
  created_at: "2026-10-01T00:00:00Z",
  expires_at: inDays(60),
  data_source: "manual",
  source_platform: null,
  business: null,
  service_details: [{ direction: "offering", rate_type: null, rate_amount: null, travel_willingness: null }],
  ...extra,
});

// Fencers near Orange found online, for the post / text / answer flow.
const fencer = (n, title, suburb, postcode) => ({
  id: `f0000000-0000-4000-8000-00000000000${n}`,
  anonymised_id: `f${n}`,
  slug: `test-fencer-${n}`,
  kind: "service_offering",
  title,
  // What the database wrote for every page we made: filler, never shown.
  description: `${title} operates as a local fencing contractor servicing ${suburb} and surrounding regional properties.`,
  postcode,
  state: "NSW",
  status: "active",
  category_id: 1,
  business_id: `b0000000-0000-4000-8000-0000000000f${n}`,
  user_id: null,
  created_at: "2026-10-01T00:00:00Z",
  expires_at: inDays(20),
  data_source: "scraped",
  source_platform: "yellow_pages",
  source_url: "https://example.test/listing",
  contact_phone: null,
  contact_email: null,
  suburb,
});
const FENCERS = [
  fencer(1, "Test Fencing One", "Orange", "2800"),
  fencer(2, "Test Fencing Two", "Molong", "2866"),
  fencer(3, "Test Fencing Three", "Bathurst", "2795"),
  fencer(4, "Test Fencing Four", "Cowra", "2794"),
  fencer(5, "Test Fencing Asked To Be Left Alone", "Orange", "2800"),
  // The same business as number 5, found on another site and not marked itself.
  fencer(6, "Test Fencing asked to be left alone", "Orange", "2800"),
];
export const FENCER_MOBILES = ["0491570006", "0491570156", "0491570157", "0491570158", "0491570159", "0491570110"];

const LISTINGS = [
  card(1, "Northern Tablelands Rural Fencing, Yard Building & Livestock Handling Solutions Pty Ltd", {
    data_source: "scraped",
    source_platform: "yellow_pages",
    business: { claim_status: "unclaimed", claimed_by: null, ...PRIVATE_CONTACT },
    ...PRIVATE_CONTACT,
  }),
  card(2, "Wooloomooloobarrabooliefencingcontractorsaustralia", { data_source: "scraped", source_platform: "adzuna", business: { claim_status: "claimed" } }),
  card(3, "Murrumbidgee Fencing & Steel Contracting Services (Riverina and Southern Tablelands)", { business: { claim_status: "abn_verified" } }),
  card(4, "Short Fencing", { business: { claim_status: "claimed", claimed_by: "66666666-6666-4666-8666-666666666666" } }),
  card(5, "Owner Posted Fencing With A Fairly Long Business Name That Wraps", {}),
  // A farmer's job request. Its contact shows to signed-in people only.
  card(6, "Two kilometres of stock fence", {
    slug: "request-1",
    kind: "service_request",
    contact_phone: "0400 777 888",
    contact_best_time: "Evenings",
  }),
  ...FENCERS,
  // A profile its owner runs: the "member" persona.
  card(7, "Test Owner Fencing", {
    data_source: "claimed",
    user_id: "11111111-1111-4111-8111-111111111111",
    business: { claim_status: "claimed", claimed_by: "11111111-1111-4111-8111-111111111111" },
    expires_at: "2099-12-31T00:00:00+00:00",
  }),
];

// Other trades: a shearer with a mobile, a welder with a landline, and a carrier
// that stays down until work.spec.ts puts it up (other checks need no freight).
const TRADES = [
  { ...fencer(7, "Test Shearing Team", "Parkes", "2870"), category_id: 2 },
  { ...fencer(8, "Test Welding", "Orange", "2800"), category_id: 3 },
  { ...fencer(9, "Test Stock Carriers", "Dubbo", "2830"), category_id: 4, kind: "freight", status: "closed" },
];
export const TRADE_NUMBERS = { mobile: "0491571266", landline: "0255500142", carrier: "0491571491" };
const TRADE_PHONES = Object.values(TRADE_NUMBERS);

const fresh = () => ({
  listings: structuredClone([...LISTINGS, ...TRADES]),
  categories: [{ id: 1, slug: "fencing-contractor", label: "Fencing contractor", pillar: "services", country_code: "AU", active: true, sort_order: 1 },
    { id: 2, slug: "shearing-team", label: "Shearing team", pillar: "services", country_code: "AU", active: true, sort_order: 2 },
    { id: 3, slug: "welding-fabrication", label: "Welding & fabrication", pillar: "services", country_code: "AU", active: true, sort_order: 3 },
    { id: 4, slug: "livestock-freight", label: "Livestock freight", pillar: "freight", country_code: "AU", active: true, sort_order: 4 },
    { id: 5, slug: "services-other", label: "Other rural service", pillar: "services", country_code: "AU", active: true, sort_order: 5 }],
  businesses: [...FENCERS, ...TRADES].map((f) => ({ id: f.business_id, trading_name: f.title, legal_name: null, canonical_business_id: null, claim_status: "unclaimed", claimed_by: null, status: "active", suburb: f.suburb, postcode: f.postcode, contact_phone: null, contact_email: null, website_url: null })),
  listing_sources: FENCERS.map((f, i) => ({ listing_id: f.id, raw_payload: { phone: FENCER_MOBILES[i], email: `fencer${i + 1}@example.test` } })).concat(TRADES.map((t, i) => ({ listing_id: t.id, raw_payload: { phone: TRADE_PHONES[i] } }))),
  business_outreach: [{ business_id: FENCERS[4].business_id, outreach_status: "do_not_contact" }],
  regions: [
    ...["2800", "2866", "2795", "2794", "2870", "2830"].map((postcode) => ({ postcode, state: "NSW", region_name: "Central West" })),
    { postcode: "2546", state: "NSW", region_name: "South Coast" },
  ],
  policy_versions: [{ id: "p0000000-0000-4000-8000-000000000001", kind: "combined", effective_from: "2026-04-25T00:00:00Z" }],
  confirmed_fencers: [],
  job_ratings: [],
  phone_checks: [],
  listing_enquiries: [],
  service_details: [],
  fencer_private: [],
  fencer_photos: [],
  fencing_jobs: [],
  fencing_job_matches: [],
  work_calendars: [],
  work_calendar_links: [],
  published_contacts: [],
  listing_fix_requests: [],
  events: [],
});

/** Tables a visitor's key must never reach. Mirrors the grants in the draft SQL. */
const SERVICE_ONLY = new Set(["fencer_private", "fencer_photos", "fencing_jobs", "fencing_job_matches", "events", "listing_sources", "business_outreach", "phone_checks", "listing_enquiries", "work_calendar_links", "listing_fix_requests"]);
const NO_VISITOR_WRITES = new Set(["confirmed_fencers", "job_ratings", "listings", "work_calendars", "published_contacts"]);

// Column names from the draft SQL, so a typo fails here and not in production.
const COLUMNS = {
  work_calendars: "listing_id booked_days updated_at",
  work_calendar_links: "listing_id token created_at",
  published_contacts: "business_id result phone page_url checked_at shown removed_at",
  listing_fix_requests: "id created_at listing_id kind message reply_to ip undo settled_at",
  confirmed_fencers: "listing_id confirmed_on confirmed_how skills base_postcode travel_km public_phone photo_urls jobs_done last_active_on created_at updated_at work_types about phone_checked_on rating_count rating_total",
  fencer_private: "listing_id stopped_at waiting added_ip user_agent created_at updated_at",
  fencer_photos: "id listing_id path url status created_at",
  job_ratings: "job_id listing_id stars words signed status rated_on created_at",
  phone_checks: "id listing_id mobile code_hash tries created_ip created_at expires_at passed_at",
  fencing_jobs:
    "id reference created_at updated_at work notes board_name board_mobile board_at skill postcode metres timing farmer_token poster_ip user_agent outcome outcome_listing_id outcome_metres outcome_cost outcome_at materials_name materials_mobile materials_metres materials_asked_at materials_sent_at",
  fencing_job_matches:
    "job_id listing_id rank distance_km token created_at text_tapped_at call_tapped_at replied_at reply_kind reply_price reply_per reply_call_on reply_call_part needs_check done_at",
};
const columns = (t) => (COLUMNS[t] ? new Set(COLUMNS[t].split(" ")) : null);

const DEFAULTS = {
  listing_fix_requests: () => ({ id: randomUUID(), created_at: new Date().toISOString(), undo: null, settled_at: null }),
  published_contacts: () => ({ shown: false, removed_at: null }),
  fencing_jobs: () => ({
    id: randomUUID(), reference: `JOB-T${Math.random().toString(36).slice(2, 9).toUpperCase()}`, created_at: new Date().toISOString(),
    work: "fencing", notes: null, board_name: null, board_mobile: null, board_at: null,
    outcome: null, outcome_listing_id: null, outcome_metres: null, outcome_cost: null, outcome_at: null, materials_asked_at: null, materials_sent_at: null,
  }),
  fencing_job_matches: () => ({ created_at: new Date().toISOString(), text_tapped_at: null, call_tapped_at: null, replied_at: null, reply_kind: null, needs_check: false, done_at: null }),
  confirmed_fencers: () => ({ work_types: [], about: null, phone_checked_on: null, rating_count: 0, rating_total: 0 }),
  job_ratings: () => ({ status: "waiting", rated_on: new Date().toISOString().slice(0, 10), created_at: new Date().toISOString() }),
  phone_checks: () => ({ id: randomUUID(), created_at: new Date().toISOString(), tries: 0, passed_at: null }),
  fencer_private: () => ({ created_at: new Date().toISOString(), stopped_at: null, waiting: null }),
  fencer_photos: () => ({ id: randomUUID(), created_at: new Date().toISOString(), status: "waiting" }),
  listings: () => ({ id: randomUUID(), anonymised_id: Math.random().toString(36).slice(2, 8), created_at: new Date().toISOString(), expires_at: inDays(30), state: "NSW", business: null, user_id: null }),
};
const KEYS = { published_contacts: "business_id", business_outreach: "business_id", confirmed_fencers: "listing_id", fencer_private: "listing_id", job_ratings: "job_id" };

/** alias: [table, my column, their column, many] */
const LINKS = {
  work_calendar_links: { listing: ["listings", "listing_id", "id"] },
  listing_fix_requests: { listing: ["listings", "listing_id", "id"] },
  listings: { sources: ["listing_sources", "id", "listing_id", true], business: ["businesses", "business_id", "id"], category: ["categories", "category_id", "id"] },
  business_outreach: { businesses: ["businesses", "business_id", "id"] },
  confirmed_fencers: { listing: ["listings", "listing_id", "id"] },
  fencing_job_matches: { listing: ["listings", "listing_id", "id"] },
  fencer_private: { listing: ["listings", "listing_id", "id"] },
  fencer_photos: { listing: ["listings", "listing_id", "id"] },
  job_ratings: { listing: ["listings", "listing_id", "id"] },
  listing_enquiries: { listing: ["listings", "listing_id", "id"] },
  fencing_jobs: { matches: ["fencing_job_matches", "id", "job_id", true] },
};

export let db = fresh();
export const reset = () => {
  db = fresh();
};

function splitTop(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim());
}

class BadRequest extends Error {}

function project(table, row, select) {
  if (!select || select === "*") return row;
  const known = columns(table);
  const out = {};
  for (const part of splitTop(select.replace(/\s+/g, ""))) {
    const embed = /^(?:([a-z_]+):)?([a-z_]+)(![a-z]+)?\((.*)\)$/.exec(part);
    if (!embed) {
      if (part === "*") Object.assign(out, row);
      else {
        if (known && !known.has(part)) throw new BadRequest(`column ${table}.${part} does not exist`);
        out[part] = row[part] ?? null;
      }
      continue;
    }
    const alias = embed[1] ?? embed[2];
    if (row[alias] !== undefined) {
      out[alias] = row[alias];
      continue;
    }
    const link = LINKS[table]?.[alias];
    if (!link) {
      out[alias] = null;
      continue;
    }
    const [other, mine, theirs, many] = link;
    const rows = db[other].filter((r) => r[theirs] === row[mine]).map((r) => project(other, r, embed[4]));
    out[alias] = many ? rows : rows[0] ?? null;
    if (embed[3] === "!inner" && !rows.length) return null;
  }
  return out;
}

const same = (a, b) => String(a) === b;
const cmp = (a, b) => {
  const [x, y] = [Date.parse(a), Date.parse(b)];
  return Number.isNaN(x) || Number.isNaN(y) ? Number(a) - Number(b) : x - y;
};

function test(value, expr) {
  if (expr.startsWith("not.")) return !test(value, expr.slice(4));
  const dot = expr.indexOf(".");
  const op = expr.slice(0, dot);
  const arg = expr.slice(dot + 1);
  if (op === "is") return arg === "null" ? value === null || value === undefined : same(value, arg);
  if (value === null || value === undefined) return false;
  if (op === "eq") return same(value, arg);
  if (op === "neq") return !same(value, arg);
  if (op === "like" || op === "ilike") {
    const pattern = arg.split("%").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}$`, op === "ilike" ? "i" : "").test(String(value));
  }
  if (op === "cs") return arg.slice(1, -1).split(",").filter(Boolean).every((x) => (value ?? []).includes(x.replace(/^"|"$/g, "")));
  if (op === "in") return arg.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(value));
  const c = cmp(value, arg);
  return { gt: c > 0, gte: c >= 0, lt: c < 0, lte: c <= 0 }[op] ?? true;
}

const CONTROL = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "or"]);

function matching(table, params) {
  const known = columns(table);
  let rows = db[table];
  for (const [key, expr] of params) {
    if (CONTROL.has(key)) continue;
    if (key.includes(".")) {
      const [other, col] = key.split(".");
      // Asked for by the other table's name or by the name the query gave it.
      const [alias, link] = Object.entries(LINKS[table] ?? {}).find(([a, l]) => a === other || l[0] === other) ?? [];
      if (link) {
        rows = rows.filter((r) =>
          r[alias] ? test(r[alias][col], expr) : db[link[0]].some((o) => o[link[2]] === r[link[1]] && test(o[col], expr))
        );
      }
      continue;
    }
    if (known && !known.has(key)) throw new BadRequest(`column ${table}.${key} does not exist`);
    rows = rows.filter((r) => test(r[key], expr));
  }
  const either = params.get("or");
  if (either) {
    const parts = splitTop(either.replace(/^\(|\)$/g, "")).map((p) => [p.slice(0, p.indexOf(".")), p.slice(p.indexOf(".") + 1)]);
    rows = rows.filter((r) => parts.some(([col, expr]) => test(r[col], expr)));
  }
  return rows;
}

/** set_work_days() from the draft SQL, near enough. */
export function setWorkDays({ p_token, p_days, p_booked }) {
  const link = db.work_calendar_links.find((l) => l.token === p_token);
  if (!link) return [];
  let row = db.work_calendars.find((c) => c.listing_id === link.listing_id);
  if (!row) db.work_calendars.push((row = { listing_id: link.listing_id, booked_days: [] }));
  row.booked_days = (p_booked ? [...new Set([...row.booked_days, ...p_days])] : row.booked_days.filter((d) => !p_days.includes(d))).sort();
  row.updated_at = new Date().toISOString();
  return [row];
}

/** apply_fix_request() and undo_fix_request() from the draft SQL, near enough. */
export function applyFix({ p_id }) {
  const q = db.listing_fix_requests.find((r) => r.id === p_id && !r.undo && !r.settled_at);
  const l = q && db.listings.find((r) => r.id === q.listing_id && r.data_source === "scraped" && !r.user_id);
  if (!l || q.kind === "fix") return false;
  q.undo = {};
  const c = db.published_contacts.find((r) => r.business_id === l.business_id);
  if (c) {
    q.undo.number = { shown: c.shown, removed_at: c.removed_at };
    Object.assign(c, { shown: false, removed_at: new Date().toISOString() });
  }
  if (q.kind === "take_down") {
    const pages = db.listings.filter((r) => r.business_id === l.business_id && ["active", "expired"].includes(r.status));
    q.undo.listings = pages.map((r) => ({ id: r.id, status: r.status }));
    for (const r of pages) r.status = "pending_review";
    const b = db.businesses.find((r) => r.id === l.business_id);
    q.undo.business = b?.status === "active";
    if (b) b.status = "hidden";
  }
  return true;
}
export function undoFix({ p_id }) {
  const q = db.listing_fix_requests.find((r) => r.id === p_id && r.undo && !r.settled_at);
  if (!q) return false;
  const l = db.listings.find((r) => r.id === q.listing_id);
  if (q.undo.number) Object.assign(db.published_contacts.find((r) => r.business_id === l.business_id), q.undo.number);
  for (const p of q.undo.listings ?? []) db.listings.find((r) => r.id === p.id).status = p.status;
  if (q.undo.business) db.businesses.find((r) => r.id === l.business_id).status = "active";
  q.settled_at = new Date().toISOString();
  return true;
}

/** Answers one /rest/v1/<table> call, or null when the table isn't kept here. */
export function rest(table, method, params, headers, body, isService) {
  if (!db[table]) return null;
  if (!isService && (SERVICE_ONLY.has(table) || (method !== "GET" && method !== "HEAD" && NO_VISITOR_WRITES.has(table)))) {
    return { status: 401, body: { code: "42501", message: `permission denied for table ${table}` } };
  }
  const prefer = headers.prefer ?? "";
  const single = (headers.accept ?? "").includes("vnd.pgrst.object");
  const select = params.get("select");
  try {
    let rows;
    if (method === "GET" || method === "HEAD") {
      rows = matching(table, params);
      const order = params.get("order")?.split(",")[0]?.split(".");
      if (order) rows = [...rows].sort((a, b) => (cmp(a[order[0]], b[order[0]]) || 0) * (order[1] === "desc" ? -1 : 1));
      const total = rows.length;
      const skip = Number(params.get("offset") ?? 0);
      if (params.get("limit")) rows = rows.slice(skip, skip + Number(params.get("limit")));
      rows = rows.map((r) => project(table, r, select)).filter(Boolean);
      if (single) return rows.length === 1 ? { status: 200, body: rows[0] } : { status: 406, body: { code: "PGRST116", details: `The result contains ${rows.length} rows` } };
      return { status: 200, body: method === "HEAD" ? null : rows, headers: { "content-range": `0-${Math.max(rows.length - 1, 0)}/${total}` } };
    }
    const known = columns(table);
    const check = (r) => {
      for (const k of Object.keys(r)) if (known && !known.has(k)) throw new BadRequest(`column ${k} of ${table} does not exist`);
      return r;
    };
    if (method === "POST") {
      rows = (Array.isArray(body) ? body : [body]).map(check).map((r) => {
        const key = KEYS[table];
        const old = key && prefer.includes("merge-duplicates") ? db[table].find((x) => x[key] === r[key]) : null;
        if (old) return Object.assign(old, r);
        const row = { ...(DEFAULTS[table]?.() ?? {}), ...r };
        db[table].push(row);
        return row;
      });
    } else if (method === "PATCH") {
      check(body);
      rows = matching(table, params);
      for (const r of rows) Object.assign(r, body);
    } else if (method === "DELETE") {
      rows = matching(table, params);
      db[table] = db[table].filter((r) => !rows.includes(r));
    }
    if (!prefer.includes("return=representation")) return { status: 204, body: null };
    const back = rows.map((r) => project(table, r, select));
    if (single) return back.length === 1 ? { status: 200, body: back[0] } : { status: 406, body: { code: "PGRST116", details: `The result contains ${back.length} rows` } };
    return { status: 200, body: back };
  } catch (e) {
    if (e instanceof BadRequest) return { status: 400, body: { code: "42703", message: e.message } };
    throw e;
  }
}
