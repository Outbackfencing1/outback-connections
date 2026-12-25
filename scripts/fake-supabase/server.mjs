// A tiny stand-in for the Supabase API, for checking built pages with fake
// signed-in people. LOCAL ONLY: fixture data, fake contacts, no hosted service.
// Persona tokens are "persona:<name>" inside an unsigned JWT; /auth/v1/user
// answers for them, /rest/v1 answers from the fixtures below.
import http from "node:http";
import { applyFix, db, PRIVATE, reset, rest, setWorkDays, undoFix } from "./store.mjs";

export { PRIVATE };

export const PERSONAS = {
  member: { id: "11111111-1111-4111-8111-111111111111", is_admin: false, is_staff: false },
  staff: { id: "44444444-4444-4444-8444-444444444444", is_admin: false, is_staff: true },
  admin: { id: "22222222-2222-4222-8222-222222222222", is_admin: true, is_staff: false },
};

const PROSPECTS = [
  {
    business_id: "b0000000-0000-4000-8000-000000000001",
    business_name: "Fixture Fencing Co",
    suburb: "Dalmeny",
    postcode: "2546",
    state_code: "NSW",
    contact_phone: "0400 000 000",
    contact_email: "fixture@example.test",
    website_url: null,
    source_platform: "yellow_pages",
    source_url: "https://example.test/listing",
    claim_status: "unclaimed",
    listing_id: "l0000000-0000-4000-8000-000000000001",
    listing_slug: "fixture-fencing-co",
    listing_kind: "service_offering",
    listing_status: "active",
    category_id: 1,
    category_slug: "fencing-contractor",
    category_label: "Fencing contractor",
    outreach_status: "follow_up",
    assigned_to: null,
    assigned_name: "Ali",
    last_contacted_at: "2026-10-01T00:00:00Z",
    next_follow_up_at: "2026-10-08T00:00:00Z",
    latest_note: "Fixture note",
    updated_at: "2026-10-01T00:00:00Z",
  },
];

// Main's fixtures: profiles, claims and expiring listings, answered by their own
// ids. Everything else lives in store.mjs.
export const UNCLAIMED_BIZ = "b0000000-0000-4000-8000-0000000000a1"; // trust summary fails, as before trust_4
export const UNCLAIMED_BIZ_AFTER = "b0000000-0000-4000-8000-0000000000a2"; // trust summary works, as after it
const PRIVATE_CONTACT = { contact_phone: PRIVATE.phone, contact_email: PRIVATE.email };
const businessRow = (id) => ({
  id,
  trading_name: "Found Online Fixture Fencing",
  legal_name: null,
  claim_status: "unclaimed",
  claimed_by: null,
  website_url: null,
  suburb: "Dalmeny",
  postcode: "2546",
  state_code: "NSW",
  ...PRIVATE_CONTACT,
});
const TRUSTED_PROFILES = [
  {
    profile_id: UNCLAIMED_BIZ,
    user_id: null,
    business_id: UNCLAIMED_BIZ,
    name: "Found Online Fixture Fencing",
    postcode: "2546",
    suburb: "Dalmeny",
    state: "NSW",
    ...PRIVATE_CONTACT,
    abn: null,
    abn_verified: false,
    is_claimed_business: false,
    availability_status: "available",
    outback_verified: true,
    insurances_held: [],
    role_tags: [],
    services_offered: [],
    photo_urls: [],
    active_listings_count: 1,
    completed_deals_count: 0,
    review_count: 0,
    top_tags: [],
  },
];
// Marked claimed, but the owner deleted their account: nobody is behind it.
TRUSTED_PROFILES.push({
  ...TRUSTED_PROFILES[0],
  profile_id: "b0000000-0000-4000-8000-0000000000a3",
  business_id: "b0000000-0000-4000-8000-0000000000a3",
  name: "Ownerless Fixture Fencing",
  bio: "Rural fencing near Dalmeny. Contact direct by phone or request a quote below.",
  abn: "51824753556",
  abn_verified: true,
  is_claimed_business: true,
});
// A real owner, with an ABN on file that the register hasn't confirmed.
TRUSTED_PROFILES.push({
  ...TRUSTED_PROFILES[1],
  profile_id: "66666666-6666-4666-8666-666666666666",
  user_id: "66666666-6666-4666-8666-666666666666",
  business_id: "b0000000-0000-4000-8000-0000000000a4",
  name: "Owned Fixture Fencing",
  abn_verified: false,
  bio: null,
  contact_phone: "0400 555 666",
  contact_email: null,
  availability_status: null,
});

// The same owner's second business: same profile, its own card.
TRUSTED_PROFILES.push({
  ...TRUSTED_PROFILES[2],
  business_id: "b0000000-0000-4000-8000-0000000000a6",
  name: "Second Owned Fixture Haulage",
  abn: null,
});

// Past the first 200, so only a search by town or name brings it back.
export const FAR_DOWN = "Far Down The List Fencing";
const FAR_DOWN_PROFILE = {
  ...TRUSTED_PROFILES[0],
  profile_id: "b0000000-0000-4000-8000-0000000000a5",
  business_id: "b0000000-0000-4000-8000-0000000000a5",
  name: FAR_DOWN,
  suburb: "Armidale",
  postcode: "2350",
};
// The owned one's own page, with an address too long for a narrow phone.
export const OWNED_USER = "66666666-6666-4666-8666-666666666666";

// A claim whose claimant wrote their own "evidence". The page must show what
// the sign-in system and private storage say instead.
const CLAIM_BIZ = "b0000000-0000-4000-8000-0000000000c1";
const CLAIM_LISTING = "c0000000-0000-4000-8000-0000000000c1";
export const CLAIM = {
  forgedEmail: "real-owner@example.test",
  forgedReason: "Confirmed sign-in email matches the business email on file.",
  realEmail: "stranger@shared-provider.test",
  phoneOnFile: "0400 333 444",
};
const CLAIMS = [
  {
    id: "c1a00000-0000-4000-8000-000000000001",
    status: "pending",
    method: "email_domain",
    created_at: "2026-12-01T00:00:00Z",
    claimant_user_id: "55555555-5555-4555-8555-555555555555",
    evidence: {
      claimant_email: CLAIM.forgedEmail,
      verification_reason: CLAIM.forgedReason,
      phone_matches_file: true,
      phone: "0400 999 888",
      abn: "51824753556",
      abr_entity_name: "FORGED PTY LTD",
      note: { not: "text" },
    },
    business: {
      id: CLAIM_BIZ,
      trading_name: "Being Claimed Fixture Fencing",
      legal_name: null,
      postcode: "2546",
      state_code: "NSW",
      contact_phone: null,
      contact_email: null,
      website_url: null,
      abn: null,
      claim_status: "unclaimed",
      source_platform: "yellow_pages",
    },
  },
];

const SUMMARY_AFTER = {
  ...TRUSTED_PROFILES[0],
  display_name: "Found Online Fixture Fencing",
  trading_name: "Found Online Fixture Fencing",
  contact_phone: null,
  contact_email: null,
  claim_status: "unclaimed",
  claimed_at: null,
  active_listings_count: 0,
  availability_status: null,
  recent_reviews: [],
  vouch_count: 0,
  equipment_summary: [],
};

// Expiring listings: two still showing, one lapsed. Saves change these rows.
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const expiring = (n, title, days, business_id = UNCLAIMED_BIZ) => ({
  id: `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  title,
  slug: `expiring-${n}`,
  kind: "service_offering",
  postcode: "2546",
  state: "NSW",
  data_source: "scraped",
  source_platform: "yellow_pages",
  source_url: "https://example.test/listing",
  user_id: null,
  status: "active",
  under_review: false,
  flag_count: 0,
  canonical_listing_id: null,
  expires_at: inDays(days),
  business_id,
  metadata: { source_url_kind: n === 2 ? "search" : "site" },
  businesses: {
    id: business_id,
    trading_name: title,
    suburb: "Dalmeny",
    website_url: "https://example.test/",
    claim_status: "unclaimed",
    status: "active",
  },
});
const EXPIRING = [
  expiring(1, "Northern Tablelands Rural Fencing, Yard Building & Livestock Handling Solutions Pty Ltd", 2),
  expiring(2, "Wooloomooloobarrabooliefencingcontractorsaustralia", 9),
  expiring(3, "Lapsed Fixture Fencing", -4),
  expiring(4, "Asked To Be Removed Fencing", 3, "b0000000-0000-4000-8000-0000000000d1"),
  expiring(5, "Not Interested Fencing", 12, "b0000000-0000-4000-8000-0000000000d2"),
  // The same business as number 4, found on another site.
  expiring(6, "Asked to be Removed - Fencing", 4, "b0000000-0000-4000-8000-0000000000d3"),
  // More "Couldn't confirm" entries than fit on one page.
  ...Array.from({ length: 26 }, (_, i) => {
    const r = expiring(101 + i, `Unconfirmed Fixture ${i + 1} Fencing`, -40 + i);
    return { ...r, metadata: { ...r.metadata, last_check_result: "not_found" } };
  }),
];
const outreachBusiness = (r) => ({
  id: r.business_id,
  trading_name: r.title,
  legal_name: r.title,
  postcode: r.postcode,
  canonical_business_id: null,
});
const OUTREACH = [
  { business_id: EXPIRING[3].business_id, outreach_status: "do_not_contact", businesses: outreachBusiness(EXPIRING[3]) },
  { business_id: EXPIRING[4].business_id, outreach_status: "not_interested", businesses: outreachBusiness(EXPIRING[4]) },
];
function expiringRows(q) {
  return EXPIRING.filter((r) => {
    if (q.getAll("business_id").some((f) => f.startsWith("not.in.") && f.includes(r.business_id))) return false;
    const unconfirmed = r.metadata.last_check_result === "not_found";
    if (q.get("metadata->>last_check_result") === "eq.not_found" && !unconfirmed) return false;
    if ((q.get("or") ?? "").includes("last_check_result") && unconfirmed) return false;
    return q.getAll("expires_at").every((f) => {
      const at = Date.parse(f.slice(f.indexOf(".") + 1));
      return f.startsWith("gt.") ? Date.parse(r.expires_at) > at : Date.parse(r.expires_at) <= at;
    });
  });
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const tokenFor = (name) =>
  `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: PERSONAS[name].id, role: "authenticated", aud: "authenticated", persona: name, exp: Math.floor(Date.now() / 1000) + 3600 })}.x`;

export function sessionCookie(name, supabaseUrl) {
  const access_token = tokenFor(name);
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const user = { id: PERSONAS[name].id, aud: "authenticated", role: "authenticated", email: `${name}@example.test` };
  const session = { access_token, token_type: "bearer", expires_in: 3600, expires_at, refresh_token: "fake-refresh", user };
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  return { name: `sb-${ref}-auth-token`, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url") };
}

function personaOf(req) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  try {
    const p = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    return PERSONAS[p.persona] ? p.persona : null;
  } catch {
    return null;
  }
}

const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { "content-type": "application/json", ...headers });
  res.end(body === null && code === 204 ? undefined : JSON.stringify(body));
};

/** The key that skips row security. Pass it as SUPABASE_SERVICE_ROLE_KEY. */
export const SERVICE_KEY = "fake-service";
const writes = [];
const files = new Map();

const readBody = async (req) => {
  const parts = [];
  for await (const p of req) parts.push(p);
  return Buffer.concat(parts);
};
const asJson = (buf) => {
  try {
    return JSON.parse(buf.toString());
  } catch {
    return null;
  }
};

/** Things the checks ask for directly: /__state, /__reset, /__patch and photo storage. */
function extras(req, res, url, buf) {
  const p = url.pathname;
  if (p === "/__state") return send(res, 200, { db, writes, files: [...files.keys()] });
  if (p === "/__reset") {
    reset();
    writes.length = 0;
    files.clear();
    return send(res, 200, { ok: true });
  }
  if (p === "/__add") {
    const { table, row } = asJson(buf);
    db[table].push(row);
    return send(res, 200, { ok: true });
  }
  if (p === "/__patch") {
    const { table, match, values } = asJson(buf);
    const hit = db[table].filter((r) => Object.entries(match).every(([k, v]) => r[k] === v));
    for (const r of hit) Object.assign(r, values);
    return send(res, 200, { changed: hit.length });
  }
  const store = /^\/storage\/v1\/object\/(public\/)?listing-photos\/?(.*)$/.exec(p);
  if (!store) return false;
  if (store[1]) {
    const file = files.get(store[2]);
    if (!file) return send(res, 404, {});
    res.writeHead(200, { "content-type": file.type });
    return res.end(file.bytes);
  }
  if ((req.headers.authorization ?? "") !== `Bearer ${SERVICE_KEY}`) return send(res, 403, { message: "not allowed" });
  if (req.method === "DELETE") {
    for (const f of asJson(buf)?.prefixes ?? []) files.delete(f);
    return send(res, 200, []);
  }
  files.set(store[2], { bytes: buf, type: req.headers["content-type"] ?? "image/jpeg" });
  return send(res, 200, { Key: `listing-photos/${store[2]}`, path: store[2] });
}

/** Main's fixtures. False means "not one of ours, ask store.mjs". */
function fixtures(req, res, table, q, json, { isService, staffish }) {
  const reading = req.method === "GET" || req.method === "HEAD";
  const inside = isService || staffish;
  const id = q.get("id") ?? "";
  if (table === "businesses" && reading) {
    if (id.startsWith("eq.") && [UNCLAIMED_BIZ, UNCLAIMED_BIZ_AFTER].includes(id.slice(3))) return send(res, 200, [businessRow(id.slice(3))]);
    if (inside && (q.get("postcode") ?? "").startsWith("in.")) return send(res, 200, [...EXPIRING.map(outreachBusiness), ...db.businesses]);
  }
  if (table === "business_outreach" && reading && inside) {
    return send(res, 200, [...OUTREACH, ...rest(table, "GET", q, {}, null, true).body]);
  }
  if (table === "listing_sources" && reading && inside && (q.get("listing_id") ?? "").includes(CLAIM_LISTING)) {
    return send(res, 200, [{ listing_id: CLAIM_LISTING, raw_payload: { phone: CLAIM.phoneOnFile, email: "owner@shared-provider.test" } }]);
  }
  if (table === "listing_sources" && reading && staffish && !isService) {
    return send(res, 200, EXPIRING.map((r) => ({ listing_id: r.id, raw_payload: { phone: "0400 000 000" } })));
  }
  if (table !== "listings") return false;
  if (reading && (q.get("business_id") ?? "").includes(CLAIM_BIZ)) return send(res, 200, [{ id: CLAIM_LISTING, business_id: CLAIM_BIZ }]);
  if (req.method === "PATCH") {
    const row = EXPIRING.find((r) => id === `eq.${r.id}`);
    if (!row) return false;
    Object.assign(row, json);
    return send(res, 200, [{ id: row.id }]);
  }
  // The expiring page and its save button ask for "businesses(" with no other name for it.
  if (!reading || !inside || !/(?<!:)businesses(!inner)?\(/.test(q.get("select") ?? "")) return false;
  if (id.startsWith("in.")) return send(res, 200, EXPIRING.filter((r) => id.includes(r.id)));
  const rows = expiringRows(q);
  const offset = Number(q.get("offset") ?? 0);
  // The real API refuses a page past the end.
  if (offset > 0 && offset >= rows.length) return send(res, 416, { code: "PGRST103", message: "Requested range not satisfiable" });
  const some = rows.slice(offset, offset + Number(q.get("limit") ?? rows.length));
  return send(res, 200, some, { "content-range": `${offset}-${Math.max(offset + some.length - 1, 0)}/${rows.length}` });
}

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const buf = await readBody(req);
    if (extras(req, res, url, buf) !== false) return;
    const json = asJson(buf);
    const isService = (req.headers.authorization ?? "") === `Bearer ${SERVICE_KEY}`;
    const who = personaOf(req);
    if (url.pathname === "/auth/v1/user") {
      if (!who) return send(res, 401, { code: 401, msg: "invalid token" });
      const p = PERSONAS[who];
      return send(res, 200, { id: p.id, aud: "authenticated", role: "authenticated", email: `${who}@example.test`, app_metadata: {}, user_metadata: {} });
    }
    const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    const staffish = who && (PERSONAS[who].is_admin || PERSONAS[who].is_staff);
    if (url.pathname.startsWith("/auth/v1/admin/users/")) {
      return send(res, 200, { id: url.pathname.split("/").pop(), aud: "authenticated", email: CLAIM.realEmail, email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {} });
    }
    if (url.pathname === "/rest/v1/claims" && req.method === "GET") {
      return send(res, 200, who && PERSONAS[who].is_admin ? CLAIMS : []);
    }
    if (url.pathname === "/rest/v1/user_profiles") {
      const row = who ? { is_admin: PERSONAS[who].is_admin, is_staff: PERSONAS[who].is_staff } : null;
      return single ? (row ? send(res, 200, row) : send(res, 406, { code: "PGRST116" })) : send(res, 200, row ? [row] : []);
    }
    if (url.pathname === "/rest/v1/admin_contractor_outreach") {
      const rows = staffish ? PROSPECTS : [];
      return send(res, 200, rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (url.pathname === "/rest/v1/rpc/admin_contractor_outreach_counts") {
      return send(res, 200, staffish ? [{ outreach_status: "follow_up", count: 1 }] : []);
    }
    if (url.pathname === "/rest/v1/rpc/list_trusted_profiles") {
      const find = (json?.p_postcode ?? "").toLowerCase();
      if (!find) return send(res, 200, TRUSTED_PROFILES);
      return send(res, 200, [...TRUSTED_PROFILES, FAR_DOWN_PROFILE].filter((p) =>
        p.postcode.startsWith(find) || `${p.suburb}|${p.name}`.toLowerCase().includes(find)
      ));
    }
    const fix = { "/rest/v1/rpc/apply_fix_request": applyFix, "/rest/v1/rpc/undo_fix_request": undoFix }[url.pathname];
    if (fix) return isService ? send(res, 200, fix(json)) : send(res, 401, { code: "42501", message: "permission denied" });
    if (url.pathname === "/rest/v1/rpc/set_work_days") {
      return isService ? send(res, 200, setWorkDays(json)) : send(res, 401, { code: "42501", message: "permission denied" });
    }
    if (url.pathname === "/rest/v1/rpc/get_vendor_trust_summary") {
      if (json?.p_business_id === UNCLAIMED_BIZ_AFTER) return send(res, 200, SUMMARY_AFTER);
      if (json?.p_user_id === OWNED_USER) {
        return send(res, 200, {
          ...SUMMARY_AFTER,
          user_id: OWNED_USER,
          business_id: "b0000000-0000-4000-8000-0000000000a4",
          display_name: "Owned Fixture Fencing",
          trading_name: "Owned Fixture Fencing",
          contact_phone: "0400 555 666",
          contact_email: "a.very.long.address@owned-fixture-fencing-and-rural.test",
          claim_status: "claimed",
        });
      }
      if (json?.p_business_id === UNCLAIMED_BIZ) return send(res, 404, { code: "42P01", message: 'relation "public.enquiries" does not exist' });
      const l = db.listings.find((x) => x.id === json?.p_listing_id);
      return send(res, 200, l ? { business_id: l.business_id ?? null, claim_status: "unclaimed", trading_name: l.title, postcode: l.postcode, state: l.state } : null);
    }
    const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
    if (table && fixtures(req, res, table, url.searchParams, json, { isService, staffish }) !== false) return;
    const answer = table ? rest(table, req.method, url.searchParams, req.headers, json, isService) : null;
    if (answer) {
      if (req.method !== "GET" && req.method !== "HEAD") writes.push(`${req.method} ${table}`);
      return send(res, answer.status, answer.body, answer.headers);
    }
    if (url.pathname.startsWith("/rest/v1/")) return send(res, 200, single ? {} : []);
    send(res, 404, { message: "not found" });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
