// A tiny stand-in for the Supabase API, for checking built pages with fake
// signed-in people. LOCAL ONLY: fixture data, fake contacts, no hosted service.
// Persona tokens are "persona:<name>" inside an unsigned JWT; /auth/v1/user
// answers for them, /rest/v1 answers from the fixtures below.
import http from "node:http";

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

// A contact the public must never see: it sits on an unclaimed business, the
// way the live database held them before the trust_4 draft.
export const PRIVATE = { phone: "0499 111 222", email: "private-fixture@example.test" };
export const UNCLAIMED_BIZ = "b0000000-0000-4000-8000-0000000000a1"; // trust summary fails, as before trust_4
export const UNCLAIMED_BIZ_AFTER = "b0000000-0000-4000-8000-0000000000a2"; // trust summary works, as after it
const PRIVATE_CONTACT = { contact_phone: PRIVATE.phone, contact_email: PRIVATE.email };
const businessRow = (id) => ({
  id,
  trading_name: "Unclaimed Fixture Fencing",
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
    name: "Unclaimed Fixture Fencing",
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
  display_name: "Unclaimed Fixture Fencing",
  trading_name: "Unclaimed Fixture Fencing",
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
const readBody = async (req) => {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
};

// Browse-card fixtures: long names and every badge combination ListingCard draws.
const card = (n, title, extra) => ({
  anonymised_id: `a${n}`,
  slug: `fixture-${n}`,
  kind: "service_offering",
  title,
  description: "Fixture listing for layout checks. Fencing, yards and gates across the district. Not a real business.",
  postcode: "2546",
  state: "NSW",
  created_at: "2026-10-01T00:00:00Z",
  data_source: "manual",
  source_platform: null,
  category: { slug: "fencing-contractor", label: "Fencing contractor" },
  business: null,
  service_details: [{ direction: "offering", rate_type: null, rate_amount: null, travel_willingness: null }],
  ...extra,
});
export const LISTINGS = [
  card(1, "Northern Tablelands Rural Fencing, Yard Building & Livestock Handling Solutions Pty Ltd", {
    data_source: "scraped",
    source_platform: "yellow_pages",
    business: { claim_status: "unclaimed", claimed_by: null, ...PRIVATE_CONTACT },
    ...PRIVATE_CONTACT,
  }),
  card(2, "Wooloomooloobarrabooliefencingcontractorsaustralia", { data_source: "scraped", source_platform: "adzuna", business: { claim_status: "claimed" } }),
  card(3, "Murrumbidgee Fencing & Steel Contracting Services (Riverina and Southern Tablelands)", { business: { claim_status: "abn_verified" } }),
  card(4, "Short Fencing", { business: { claim_status: "claimed" } }),
  card(5, "Owner Posted Fencing With A Fairly Long Business Name That Wraps", {}),
];

// A farmer's job request. Its contact shows to signed-in people only.
export const REQUEST = card(6, "Two kilometres of stock fence", {
  slug: "request-1",
  kind: "service_request",
  contact_phone: "0400 777 888",
  contact_best_time: "Evenings",
});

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
  res.end(JSON.stringify(body));
};

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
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
    if (url.pathname === "/rest/v1/categories") {
      const cat = { id: 1, slug: "fencing-contractor", label: "Fencing contractor", pillar: "services", active: true, sort_order: 1 };
      return single ? send(res, 200, cat) : send(res, 200, [cat]);
    }
    if (url.pathname === "/rest/v1/rpc/list_trusted_profiles") {
      const find = ((await readBody(req)).p_postcode ?? "").toLowerCase();
      if (!find) return send(res, 200, TRUSTED_PROFILES);
      return send(res, 200, [...TRUSTED_PROFILES, FAR_DOWN_PROFILE].filter((p) =>
        p.postcode.startsWith(find) || `${p.suburb}|${p.name}`.toLowerCase().includes(find)
      ));
    }
    if (url.pathname === "/rest/v1/rpc/get_vendor_trust_summary") {
      const body = await readBody(req);
      if (body.p_business_id === UNCLAIMED_BIZ_AFTER) return send(res, 200, SUMMARY_AFTER);
      if (body.p_user_id === OWNED_USER) {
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
      return send(res, 404, { code: "42P01", message: 'relation "public.enquiries" does not exist' });
    }
    // maybeSingle() reads a list and takes the only row; single() asks for an object.
    const sendOne = (row) =>
      single
        ? row
          ? send(res, 200, row)
          : send(res, 406, { code: "PGRST116", details: "The result contains 0 rows" })
        : send(res, 200, row ? [row] : []);
    if (url.pathname === "/rest/v1/businesses" && (url.searchParams.get("postcode") ?? "").startsWith("in.")) {
      return send(res, 200, staffish ? EXPIRING.map(outreachBusiness) : []);
    }
    if (url.pathname === "/rest/v1/businesses" && url.searchParams.has("id")) {
      const id = (url.searchParams.get("id") ?? "").replace("eq.", "");
      return sendOne([UNCLAIMED_BIZ, UNCLAIMED_BIZ_AFTER].includes(id) ? businessRow(id) : null);
    }
    if (url.pathname === "/rest/v1/business_outreach" && req.method === "GET") return send(res, 200, OUTREACH);
    if (url.pathname === "/rest/v1/listing_sources" && (url.searchParams.get("listing_id") ?? "").includes(CLAIM_LISTING)) {
      return send(res, 200, [{ listing_id: CLAIM_LISTING, raw_payload: { phone: CLAIM.phoneOnFile, email: "owner@shared-provider.test" } }]);
    }
    if (url.pathname === "/rest/v1/listings" && (url.searchParams.get("business_id") ?? "").includes(CLAIM_BIZ)) {
      return send(res, 200, [{ id: CLAIM_LISTING, business_id: CLAIM_BIZ }]);
    }
    if (url.pathname === "/rest/v1/listing_sources" && req.method === "GET") {
      return send(res, 200, staffish ? EXPIRING.map((r) => ({ listing_id: r.id, raw_payload: { phone: "0400 000 000" } })) : []);
    }
    if (url.pathname === "/rest/v1/listings" && req.method === "PATCH") {
      const row = EXPIRING.find((r) => url.searchParams.get("id") === `eq.${r.id}`);
      if (row) Object.assign(row, await readBody(req));
      return send(res, 200, row ? [{ id: row.id }] : []);
    }
    if (url.pathname === "/rest/v1/listings" && (url.searchParams.get("select") ?? "").includes("businesses")
      && !(url.searchParams.get("select") ?? "").includes("anonymised_id")) {
      const ids = url.searchParams.get("id") ?? "";
      if (ids.startsWith("in.")) return send(res, 200, EXPIRING.filter((r) => ids.includes(r.id)));
      const rows = expiringRows(url.searchParams);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      // The real API refuses a page past the end.
      if (offset > 0 && offset >= rows.length) {
        return send(res, 416, { code: "PGRST103", message: "Requested range not satisfiable" });
      }
      const some = rows.slice(offset, offset + Number(url.searchParams.get("limit") ?? rows.length));
      return send(res, 200, some, { "content-range": `${offset}-${Math.max(offset + some.length - 1, 0)}/${rows.length}` });
    }
    if (url.pathname === "/rest/v1/listings" && req.method === "GET") {
      const sel = url.searchParams.get("select") ?? "";
      const slug = (url.searchParams.get("slug") ?? "").replace("eq.", "");
      if (slug) {
        const row = [...LISTINGS, REQUEST].find((l) => l.slug === slug);
        return sendOne(row
          ? { id: "c0000000-0000-4000-8000-000000000001", status: "active", user_id: null, metadata: {}, expires_at: inDays(30), ...row }
          : null);
      }
      // The businesses with a profile page here have no live listing.
      const ofOne = url.searchParams.has("business_id") || url.searchParams.has("user_id");
      const rows = ofOne ? [] : sel.includes("anonymised_id") ? LISTINGS : sel.trim() === "postcode" ? LISTINGS.map((l) => ({ postcode: l.postcode })) : [];
      return send(res, 200, rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (url.pathname.startsWith("/rest/v1/")) return send(res, 200, single ? {} : []);
    send(res, 404, { message: "not found" });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
