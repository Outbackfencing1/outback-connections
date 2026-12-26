import { beforeEach, expect, it, vi } from "vitest";

// 1,500 listings, served the way Supabase does: never more than 1,000 a request.
const rows = Array.from({ length: 1500 }, (_, i) => ({
  slug: `business-${i}`,
  kind: i % 10 === 0 ? "freight" : "service_offering",
  postcode: "2800",
  state: "NSW",
  created_at: "2026-12-26T00:00:00Z",
  category: { slug: "service-earthworks", pillar: "services" },
}));
let fail = false;
function query(table: string) {
  let from = 0;
  let to = 999;
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "in", "order", "limit", "not"]) q[m] = () => q;
  q.range = (a: number, b: number) => ((from = a), (to = Math.min(b, a + 999)), q);
  q.then = (done: (v: unknown) => void) =>
    done(
      table === "categories"
        ? { data: [{ slug: "service-earthworks" }], error: null }
        : fail
          ? { data: null, error: { message: "down" } }
          : { data: rows.slice(from, to + 1), error: null }
    );
  return q;
}
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => ({ from: query }) }));
vi.mock("@/lib/regions", () => ({ regionsForPostcodes: async () => new Map(), regionSlug: () => "" }));

beforeEach(() => {
  fail = false;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "x");
});

it("lists every live listing once, past 1,000", async () => {
  const { default: sitemap } = await import("@/app/sitemap");
  const urls = (await sitemap()).map((e) => e.url).filter((u) => /business-\d+$/.test(u));
  expect(urls.length).toBe(1500);
  expect(new Set(urls).size).toBe(1500);
  expect(urls.some((u) => u.endsWith("/freight/business-0"))).toBe(true);
});

it("is never a saved copy, and a failed read still gives the main pages", async () => {
  const mod = await import("@/app/sitemap");
  expect(mod.dynamic).toBe("force-dynamic");
  fail = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const urls = (await mod.default()).map((e) => e.url);
  expect(urls.length).toBeGreaterThan(5);
  expect(urls.some((u) => /business-/.test(u))).toBe(false);
});
