import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseRobots } from "@/lib/robots-txt";
import type { SiteCheck } from "@/lib/published-contact-check";
import { checkDueSites } from "@/lib/published-contact-store";

vi.mock("@/lib/directory-checks", () => ({ outreachMarks: async () => new Map([["b3", "do_not_contact"]]) }));

describe("robots.txt", () => {
  it("lets us read when there are no rules, or they're for someone else", () => {
    expect(parseRobots("").allows("/contact")).toBe(true);
    expect(parseRobots("User-agent: Googlebot\nDisallow: /").allows("/")).toBe(true);
    expect(parseRobots("User-agent: *\nDisallow:").allows("/")).toBe(true);
  });
  it("stays out when asked, with the longest rule winning", () => {
    const r = parseRobots("User-agent: a\nUser-agent: *\nDisallow: /\nAllow: /contact # fine\nCrawl-delay: 10");
    expect([r.allows("/"), r.allows("/contact"), r.delaySeconds]).toEqual([false, true, 10]);
  });
  it("goes by our own name first", () => {
    const r = parseRobots("User-agent: *\nAllow: /\n\nUser-agent: OutbackConnections\nDisallow: /");
    expect(r.allows("/")).toBe(false);
  });
  it("reads * and $", () => {
    const r = parseRobots("User-agent: *\nDisallow: /*.php$\nDisallow: /a*b");
    expect([r.allows("/x.php"), r.allows("/x.php?y"), r.allows("/a/1/b/c"), r.allows("/a/1")]).toEqual([false, true, false, true]);
  });
});

const listing = (n: number, extra = {}) => ({
  id: `l${n}`, title: `Biz ${n}`, slug: `biz-${n}`, business_id: `b${n}`, under_review: false, flag_count: 0,
  business: { website_url: `https://biz${n}.example`, claimed_by: null },
  sources: [{ raw_payload: { phone: "0491 570 006" } }],
  ...extra,
});

function fakeAdmin(listings: unknown[], checked: unknown[] = []) {
  const saved: Record<string, unknown>[] = [];
  const data: Record<string, unknown[]> = { listings, published_contacts: checked, fencer_private: [] };
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "is", "not", "order", "limit", "range"]) q[k] = () => q;
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: data[table], error: null }).then(ok);
    q.upsert = async (row: Record<string, unknown>) => (saved.push(row), { error: null });
    return q;
  };
  return { admin: { from } as never, saved };
}

describe("looking at the websites by itself", () => {
  const yes = async (site: string): Promise<SiteCheck> => ({ result: "on_their_site", page_url: `${site}/contact` });

  it("notes a match, never shows it, and skips anyone marked do not contact or already looked at", async () => {
    const { admin, saved } = fakeAdmin([listing(1), listing(2), listing(3)], [{ business_id: "b2", result: "not_found", checked_at: "2026-12-25", removed_at: null }]);
    expect(await checkDueSites(admin, yes, 280_000)).toEqual({ looked: 1, matched: 1, failed: 0, left: 0 });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ business_id: "b1", result: "on_their_site", phone: "0491 570 006" });
    expect(saved[0]).not.toHaveProperty("shown");
  });
  it("keeps no number when it isn't on their site", async () => {
    const { admin, saved } = fakeAdmin([listing(1)]);
    await checkDueSites(admin, async () => ({ result: "not_found", page_url: null }), 280_000);
    expect(saved[0]).toMatchObject({ phone: null, page_url: null });
  });
  it("starts nothing new once the time is up", async () => {
    const { admin, saved } = fakeAdmin([listing(1), listing(2)]);
    expect(await checkDueSites(admin, yes, 0)).toMatchObject({ looked: 0, left: 2 });
    expect(saved).toEqual([]);
  });
  it("is on the timetable", () => {
    expect(readFileSync("vercel.json", "utf8")).toContain("/api/cron/check-listed-sites");
  });
});
