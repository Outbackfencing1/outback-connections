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
    business: { claim_status: "unclaimed" },
  }),
  card(2, "Wooloomooloobarrabooliefencingcontractorsaustralia", { data_source: "scraped", source_platform: "adzuna", business: { claim_status: "claimed" } }),
  card(3, "Murrumbidgee Fencing & Steel Contracting Services (Riverina and Southern Tablelands)", { business: { claim_status: "abn_verified" } }),
  card(4, "Short Fencing", { business: { claim_status: "claimed" } }),
  card(5, "Owner Posted Fencing With A Fairly Long Business Name That Wraps", {}),
];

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

// No-account job posts (app/post/quick-actions.ts) made against this fake:
// kept in memory so the confirmation page can find the row it just wrote.
export const POSTED = [];
const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const anonId = () => "LST-" + Array.from({ length: 8 }, () => ALNUM[Math.floor(Math.random() * ALNUM.length)]).join("");

async function guestPostRoutes(req, res, url, single) {
  if (url.pathname === "/rest/v1/policy_versions") {
    const row = { id: "00000000-0000-4000-8000-0000000000a1" };
    return send(res, 200, single ? row : [row]), true;
  }
  if (url.pathname === "/rest/v1/guest_post_contacts") {
    if (req.method === "POST") await readBody(req);
    return send(res, req.method === "POST" ? 201 : 200, [], { "content-range": "*/0" }), true;
  }
  if (url.pathname === "/rest/v1/listings" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString() || "{}");
    const row = { id: crypto.randomUUID(), anonymised_id: anonId(), ...(Array.isArray(body) ? body[0] : body) };
    POSTED.push(row);
    return send(res, 201, single ? row : [row]), true;
  }
  if (url.pathname === "/rest/v1/listings" && req.method === "PATCH") {
    const body = JSON.parse((await readBody(req)).toString() || "{}");
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
    const row = POSTED.find((r) => r.id === id);
    if (row) Object.assign(row, body);
    return send(res, 200, []), true;
  }
  const anon = (url.searchParams.get("anonymised_id") ?? "").replace(/^eq\./, "");
  if (url.pathname === "/rest/v1/listings" && req.method === "GET" && anon) {
    const row = POSTED.find((r) => r.anonymised_id === anon);
    const out = row ? { ...row, category: { slug: "fencing-contractor" } } : null;
    if (single) return (out ? send(res, 200, out) : send(res, 406, { code: "PGRST116" })), true;
    return send(res, 200, out ? [out] : []), true;
  }
  if (url.pathname.startsWith("/storage/v1/object/listing-photos/") && req.method === "POST") {
    await readBody(req);
    return send(res, 200, { Key: url.pathname.replace("/storage/v1/object/", "") }), true;
  }
  return false;
}

export function start(port) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const who = personaOf(req);
    if (await guestPostRoutes(req, res, url, (req.headers.accept ?? "").includes("vnd.pgrst.object"))) return;
    if (url.pathname === "/auth/v1/user") {
      if (!who) return send(res, 401, { code: 401, msg: "invalid token" });
      const p = PERSONAS[who];
      return send(res, 200, { id: p.id, aud: "authenticated", role: "authenticated", email: `${who}@example.test`, app_metadata: {}, user_metadata: {} });
    }
    const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    const staffish = who && (PERSONAS[who].is_admin || PERSONAS[who].is_staff);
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
    if (url.pathname === "/rest/v1/listings" && req.method === "GET") {
      const sel = url.searchParams.get("select") ?? "";
      const rows = sel.includes("anonymised_id") ? LISTINGS : sel.trim() === "postcode" ? LISTINGS.map((l) => ({ postcode: l.postcode })) : [];
      return send(res, 200, rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }
    if (url.pathname.startsWith("/rest/v1/")) return send(res, 200, single ? {} : []);
    send(res, 404, { message: "not found" });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
