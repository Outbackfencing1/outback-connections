// Paths that touch other people's details, run against a stand-in database: the
// daily staff-post job when a business asked to be left alone, who may be rung
// or renewed, and deleting an account.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; op: string; values?: Record<string, unknown>; filters: unknown[][] };
const calls: Call[] = [];
let answers: (c: Call) => { data?: unknown; error?: { message: string } | null };
let photos: string[] = [];
const removed: string[] = [];
let ingestResult: Record<string, unknown> = {};
let photoError: { message: string } | null = null;
const deleteUser = vi.fn(async () => {
  calls.push({ table: "auth.users", op: "delete", filters: [] });
  return { error: null as { message: string } | null };
});
const sent: { text: string }[] = [];

function query(table: string) {
  const call: Call = { table, op: "select", filters: [] };
  const q: Record<string, unknown> = {};
  for (const m of ["eq", "is", "in", "or", "not", "order", "limit", "range"]) {
    q[m] = (...a: unknown[]) => (call.filters.push([m, ...a]), q);
  }
  q.select = () => q;
  q.maybeSingle = () => q;
  q.delete = () => ((call.op = "delete"), q);
  for (const op of ["insert", "update"]) {
    q[op] = (values: Record<string, unknown>) => ((call.op = op), (call.values = values), q);
  }
  q.then = (done: (v: unknown) => unknown) => {
    calls.push(call);
    return Promise.resolve({ data: null, error: null, ...answers(call) }).then(done);
  };
  return q;
}
const admin = {
  from: query,
  rpc: async () => ({ data: ingestResult, error: null }),
  auth: { admin: { deleteUser } },
  storage: {
    from: () => ({
      list: async () => ({ data: photos.slice(0, 100).map((name) => ({ name })), error: null }),
      remove: async (paths: string[]) => {
        if (photoError) return { error: photoError };
        photos = photos.filter((p) => !paths.includes(`owner-1/${p}`));
        removed.push(...paths);
        return { error: null };
      },
    }),
  },
};

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "owner-1", email: "owner@example.test" } } }),
      signOut: async () => ({}),
    },
  }),
}));
vi.mock("@/lib/cron-auth", () => ({ authoriseCron: () => true }));
vi.mock("@/lib/email", () => ({
  DEFAULT_FROM: "from@example.test",
  NOTIFICATION_TO: "team@example.test",
  escapeHtml: (s: string) => s,
  sendEmail: async (m: { text: string }) => void sent.push(m),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(() => {
  calls.length = 0;
  sent.length = 0;
  photos = [];
  removed.length = 0;
  photoError = null;
  deleteUser.mockClear();
});

describe("daily staff-post job", () => {
  const post = {
    id: "post-1",
    title: "Exceptional Fencing",
    description: "Exceptional Fencing is a general fencing business we found listed on yellow_pages in Dalmeny, NSW.",
    postcode: "2546",
    state: "NSW",
    contact_phone: "0400 000 000",
    contact_email: null,
    source_url: null,
    created_at: "2026-10-01T00:00:00Z",
    user_id: "staff-1",
    metadata: {},
    category: { slug: "fencing-contractor" },
  };
  const run = async (action: string, entryId: string | null, entry: Record<string, unknown> | null) => {
    const { GET } = await import("@/app/api/cron/adopt-staff-posts/route");
    const { NextRequest } = await import("next/server");
    ingestResult = { listing_id: entryId, business_id: null, listing_action: action };
    answers = (c) => {
      if (c.table === "user_profiles") return { data: [{ user_id: "staff-1", is_admin: false }] };
      if (c.table !== "listings" || c.op !== "select") return { data: null };
      if (entryId && c.filters.some((f) => f[1] === "id" && f[2] === entryId)) return { data: entry };
      return { data: c.filters.some((f) => f[1] === "status" && f[2] === "active") ? [post] : null };
    };
    return (await GET(new NextRequest("http://localhost/api/cron/adopt-staff-posts"))).json();
  };

  it("still points the post at an entry that is showing with a flag on it", async () => {
    const entry = { slug: "exceptional", kind: "service_offering", metadata: {}, status: "active", under_review: false };
    expect(await run("preserved_moderation", "entry-1", entry)).toMatchObject({ ok: true, adopted: 1, held: [] });
    expect(calls.find((c) => c.table === "listings" && c.values?.canonical_listing_id)?.values).toMatchObject({
      status: "closed",
      canonical_listing_id: "entry-1",
    });
    expect(calls.some((c) => c.table === "listing_enquiries" && c.op === "update")).toBe(true);
  });

  it.each(["preserved_moderation", "updated"])("changes nothing when the entry can't be read back: %s", async (action) => {
    const body = await run(action, "entry-1", null);
    expect(body).toMatchObject({ ok: false, adopted: 0, held: [] });
    expect(body.errors).toHaveLength(1);
    expect(calls.some((c) => c.op !== "select")).toBe(false);
    expect(sent[0].text).toContain("the next run tries again");
  });

  const gone = "the entry we already have isn't showing (taken down or under review), so don't add it again";
  it.each([
    ["do not contact", "preserved_outreach", null, null, "marked do not contact, invalid or duplicate, so don't add it again"],
    ["taken down", "preserved_moderation", "entry-1", { status: "deleted_by_admin", under_review: false }, gone],
    ["under review", "preserved_moderation", "entry-1", { status: "active", under_review: true }, gone],
  ])("takes the post off the site and keeps its contact private: %s", async (_, action, entryId, entry, reason) => {
    const body = await run(action, entryId, entry);
    expect(body).toMatchObject({ ok: true, adopted: 0, errors: [] });
    expect(body.held).toEqual([{ title: post.title, reasons: [reason] }]);
    const kept = calls.findIndex((c) => c.table === "listing_sources" && c.op === "insert");
    const closed = calls.findIndex((c) => c.table === "listings" && c.op === "update");
    expect(calls[kept].values).toMatchObject({ raw_payload: { phone: "0400 000 000" } });
    expect(calls[closed].values).toMatchObject({
      status: "deleted_by_admin",
      closed_at: null,
      contact_phone: null,
      contact_email: null,
    });
    // The reason is for the team, not for anyone reading the listing's data.
    expect(JSON.stringify(calls[closed].values)).not.toContain(reason);
    expect(kept).toBeLessThan(closed);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain(reason);
    expect(sent[0].text).not.toContain("Published:");
  });
});

describe("who may be rung or renewed", () => {
  const biz = (id: string, name: string, postcode = "2800") => ({
    id,
    trading_name: name,
    legal_name: null,
    postcode,
    canonical_business_id: null,
  });
  const marked = (id: string, status: string, name: string) => ({
    business_id: id,
    outreach_status: status,
    businesses: biz(id, name),
  });

  it("follows a person's answer to the same business on another site", async () => {
    const { outreachMarks } = await import("@/lib/directory-checks");
    answers = (c) => ({
      data:
        c.table === "business_outreach"
          ? [
              marked("a1", "do_not_contact", "Smith & Sons Fencing"),
              marked("b1", "not_interested", "Jones Fencing"),
              marked("c1", "invalid_duplicate", "Brown Fencing"),
            ]
          : [
              biz("a1", "Smith & Sons Fencing"),
              biz("a2", "Smith and Sons fencing"),
              biz("a3", "Smith & Sons Fencing", "2795"),
              biz("b2", "JONES FENCING"),
              biz("c2", "Brown Fencing"),
              biz("d1", "Someone Else Fencing"),
            ],
    });
    const marks = await outreachMarks(admin as never);
    expect(Object.fromEntries(marks ?? [])).toEqual({
      a1: "do_not_contact",
      a2: "do_not_contact",
      b1: "not_interested",
      b2: "not_interested",
      c1: "invalid_duplicate",
    });
  });

  it.each(["business_outreach", "businesses"])("says it doesn't know when %s can't be read", async (table) => {
    const { outreachMarks } = await import("@/lib/directory-checks");
    answers = (c) =>
      c.table === table
        ? { error: { message: "down" } }
        : { data: [marked("a1", "do_not_contact", "Smith & Sons Fencing")] };
    expect(await outreachMarks(admin as never)).toBeNull();
  });
});

describe("deleting an account", () => {
  it("removes the photos, the replies and everything the owner added", async () => {
    const { deleteAccount } = await import("@/app/dashboard/settings/actions");
    photos = Array.from({ length: 130 }, (_, i) => `${i}.jpg`);
    answers = (c) => ({ data: c.table === "businesses" && c.op === "select" ? [{ id: "biz-1" }] : null });
    await expect(deleteAccount()).rejects.toThrow("redirect /?deleted=1");
    expect(deleteUser).toHaveBeenCalledWith("owner-1");
    expect(photos).toEqual([]);
    // Customers' reviews stop naming the owner, or they'd be deleted with them.
    const [kept, replies] = calls.filter((c) => c.table === "vendor_reviews");
    expect(kept.values).toEqual({ target_user_id: null, vendor_reply: null, vendor_replied_at: null });
    expect(kept.filters).toEqual([["eq", "target_user_id", "owner-1"], ["not", "target_business_id", "is", null]]);
    expect(replies.values).toEqual({ vendor_reply: null, vendor_replied_at: null });
    expect(replies.filters[0]).toEqual(["in", "target_business_id", ["biz-1"]]);
    const released = calls.find((c) => c.table === "businesses" && c.op === "update");
    expect(released?.values).toMatchObject({
      claimed_by: null,
      claim_status: "unclaimed",
      abn: null,
      contact_phone: null,
      photo_urls: [],
    });
    expect(released?.filters).toContainEqual(["eq", "claimed_by", "owner-1"]);
    expect(calls.at(-1)?.table).toBe("auth.users");
  });

  it("removes what they told us as a fencer, but not a request to be left out", async () => {
    const { deleteAccount } = await import("@/app/dashboard/settings/actions");
    answers = (c) => {
      if (c.op !== "select") return { data: null };
      if (c.table === "businesses") return { data: [{ id: "biz-1" }] };
      if (c.table === "listings") return { data: [{ id: "listing-1" }] };
      return { data: c.table === "fencer_photos" ? [{ path: "fencers/listing-1/a.jpg" }] : null };
    };
    await expect(deleteAccount()).rejects.toThrow("redirect /?deleted=1");
    expect(calls.find((c) => c.table === "listings")?.filters).toEqual([["or", "user_id.eq.owner-1,business_id.in.(biz-1)"]]);
    expect(removed).toEqual(["fencers/listing-1/a.jpg"]);
    const gone = calls.filter((c) => c.op === "delete" && c.table !== "auth.users");
    expect(gone.map((c) => c.table)).toEqual(["fencer_photos", "confirmed_fencers"]);
    expect(gone.every((c) => JSON.stringify(c.filters) === JSON.stringify([["in", "listing_id", ["listing-1"]]]))).toBe(true);
    expect(calls.some((c) => c.table === "fencer_private")).toBe(false);
  });

  it("keeps the account when the fencer details can't be cleared", async () => {
    const { deleteAccount } = await import("@/app/dashboard/settings/actions");
    answers = (c) =>
      c.table === "confirmed_fencers" ? { error: { message: "down" } } : { data: c.table === "listings" ? [{ id: "listing-1" }] : null };
    expect((await deleteAccount()).ok).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it.each(["vendor_reviews", "businesses", "photos"])("keeps the account when clearing %s fails", async (what) => {
    const { deleteAccount } = await import("@/app/dashboard/settings/actions");
    photos = ["1.jpg"];
    if (what === "photos") photoError = { message: "down" };
    answers = (c) =>
      c.table === what && c.op === "update"
        ? { error: { message: "down" } }
        : { data: c.table === "businesses" && c.op === "select" ? [{ id: "biz-1" }] : null };
    expect((await deleteAccount()).ok).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
    // A second try finds the businesses by their owner, so they go last.
    if (what !== "businesses") {
      expect(calls.some((c) => c.table === "businesses" && c.op === "update")).toBe(false);
    }
  });

  it("deletes nothing when it can't tell which businesses are theirs", async () => {
    const { deleteAccount } = await import("@/app/dashboard/settings/actions");
    photos = ["1.jpg"];
    answers = () => ({ error: { message: "down" } });
    expect((await deleteAccount()).ok).toBe(false);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(photos).toEqual(["1.jpg"]);
  });
});
