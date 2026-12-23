// Who is told about a new job request. A claimed business often has no email on
// its listing (we don't publish the one we found), so its owner's own is used.
import { beforeEach, describe, expect, it, vi } from "vitest";

let offerings: Record<string, unknown>[] = [];
let profiles: Record<string, string | null> = {};
let accounts: Record<string, { email: string; email_confirmed_at: string | null }> = {};
const filters: unknown[][] = [];
const sent: string[] = [];

const admin = {
  from: (table: string) => {
    let userId = "";
    const q: Record<string, unknown> = {};
    for (const m of ["select", "gt", "not", "neq", "limit", "eq"]) {
      q[m] = (...a: unknown[]) => {
        if (table === "listings") filters.push([m, ...a]);
        if (m === "eq" && a[0] === "user_id") userId = String(a[1]);
        return q;
      };
    }
    q.maybeSingle = async () => ({ data: userId in profiles ? { contact_email: profiles[userId] } : null });
    q.then = (done: (v: unknown) => unknown) => Promise.resolve({ data: offerings }).then(done);
    return q;
  },
  auth: { admin: { getUserById: async (id: string) => ({ data: { user: accounts[id] ?? null } }) } },
};

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/regions", () => ({
  regionsForPostcodes: async (codes: string[]) =>
    new Map(codes.map((c) => [c, { region_name: "Central West", state: "NSW" }])),
}));
vi.mock("@/lib/email", () => ({
  buildHtmlFooter: () => "",
  buildTextFooter: () => "",
  escapeHtml: (s: string) => s,
  sendEmail: async (m: { to: string }) => (sent.push(m.to), { ok: true }),
}));

import { notifyProvidersOfRequest } from "@/lib/request-notify";

const offering = (over: Record<string, unknown>) => ({
  id: "l1",
  postcode: "2800",
  title: "Example Fencing",
  contact_email: null,
  user_id: null,
  business: { claim_status: "claimed", claimed_by: "owner-1" },
  ...over,
});
const notify = () =>
  notifyProvidersOfRequest({
    categoryId: "c1",
    categoryLabel: "Fencing contractor",
    postcode: "2800",
    title: "Two km of stock fence",
    slug: "request-1",
    reference: "LST-TEST",
    posterId: "farmer-1",
  });

beforeEach(() => {
  offerings = [];
  profiles = {};
  accounts = {};
  filters.length = 0;
  sent.length = 0;
});

describe("job-request emails", () => {
  it("uses the listing's email when it has one", async () => {
    offerings = [offering({ contact_email: "listing@example.test" })];
    profiles = { "owner-1": "profile@example.test" };
    expect(await notify()).toEqual({ notified: 1 });
    expect(sent).toEqual(["listing@example.test"]);
  });

  it("falls back to the owner's profile, then their confirmed sign-in email", async () => {
    offerings = [offering({}), offering({ id: "l2", business: [{ claim_status: "claimed", claimed_by: "owner-2" }] })];
    profiles = { "owner-1": "profile@example.test", "owner-2": null };
    accounts = { "owner-2": { email: "signin@example.test", email_confirmed_at: "2026-12-01T00:00:00Z" } };
    expect(await notify()).toEqual({ notified: 2 });
    expect(sent).toEqual(["profile@example.test", "signin@example.test"]);
  });

  it("tells nobody when there is no owner, or their email was never confirmed", async () => {
    offerings = [
      offering({ business: { claim_status: "claimed", claimed_by: null } }),
      offering({ id: "l2" }),
    ];
    accounts = { "owner-1": { email: "typed@example.test", email_confirmed_at: null } };
    expect(await notify()).toEqual({ notified: 0 });
    expect(sent).toEqual([]);
  });

  it("emails an owner once, however many listings they have", async () => {
    offerings = [offering({}), offering({ id: "l2" })];
    profiles = { "owner-1": "Profile@example.test" };
    expect(await notify()).toEqual({ notified: 1 });
  });

  it("emails an owner once when only one of their listings has an email", async () => {
    offerings = [offering({ contact_email: "office@example.test" }), offering({ id: "l2" })];
    profiles = { "owner-1": "profile@example.test" };
    expect(await notify()).toEqual({ notified: 1 });
    expect(sent).toEqual(["office@example.test"]);
  });

  it("never tells the person who posted it", async () => {
    offerings = [
      offering({ business: { claim_status: "claimed", claimed_by: "farmer-1" } }),
      offering({ id: "l2", user_id: "farmer-1", contact_email: "own@example.test" }),
    ];
    profiles = { "farmer-1": "own@example.test" };
    expect(await notify()).toEqual({ notified: 0 });
    expect(sent).toEqual([]);
  });

  it("doesn't let owners it can't reach use up the places", async () => {
    offerings = [
      ...Array.from({ length: 25 }, (_, i) =>
        offering({ id: `none-${i}`, business: { claim_status: "claimed", claimed_by: `no-email-${i}` } })
      ),
      offering({ id: "last", contact_email: "last@example.test" }),
    ];
    expect(await notify()).toEqual({ notified: 1 });
    expect(sent).toEqual(["last@example.test"]);
  });

  it("stops at 20 people, not counting repeats", async () => {
    offerings = [
      ...Array.from({ length: 5 }, (_, i) => offering({ id: `same-${i}`, contact_email: "same@example.test" })),
      ...Array.from({ length: 25 }, (_, i) =>
        offering({
          id: `b-${i}`,
          contact_email: `b${i}@example.test`,
          business: { claim_status: "claimed", claimed_by: `b-owner-${i}` },
        })
      ),
    ];
    expect(await notify()).toEqual({ notified: 20 });
    expect(sent).toEqual(["same@example.test", ...Array.from({ length: 19 }, (_, i) => `b${i}@example.test`)]);
  });

  it("still asks the database for claimed businesses only", async () => {
    await notify();
    expect(filters).toContainEqual(["neq", "business.claim_status", "unclaimed"]);
  });
});
