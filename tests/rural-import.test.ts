import { describe, expect, it } from "vitest";
import { abnKey, planRuralImport, RURAL_COLUMNS, siteKey, type Known } from "@/lib/rural-import";

// 51 824 753 556 is the ABN Lookup site's own published example number.
const ABN = "51824753556";
const good: Record<string, string> = {
  trading_name: "Test Stock Carriers", abn: ABN, abn_status: "Active", category_slug: "livestock-freight", suburb: "Dubbo", postcode: "2830", state: "NSW",
  phone: "02 5550 0142", phone_source_url: "https://teststock.example/contact", website_url: "https://www.teststock.example", source_url: "https://teststock.example/about",
  source_name: "Own website", confidence: "high", checked_on: "2026-12-25", summary: "Carts cattle and sheep, statewide",
};
const cell = (v = "") => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const file = (...rows: Record<string, string>[]) => [RURAL_COLUMNS.join(","), ...rows.map((r) => RURAL_COLUMNS.map((c) => cell(r[c])).join(","))].join("\n");
const known: Known = { categories: new Map([["livestock-freight", "freight"], ["shearing-team", "services"], ["services-other", "services"], ["weaners", "sale"]]), listed: [] };
const plan = (rows: Record<string, string>[], k: Known = known) => {
  const p = planRuralImport(file(...rows), k, "test.csv", "2026-12-25T00:00:00Z");
  if (!p.ok) throw new Error(p.message);
  expect(p.records.length + p.refused.length + p.duplicates.length, "every row accounted for").toBe(p.rows);
  return p;
};
const why = (over: Record<string, string>) => plan([{ ...good, ...over }]).refused[0]?.why ?? "taken";

describe("the rural businesses file", () => {
  it("takes a good row, keeps the phone private and says where it came from", () => {
    const r = plan([good]).records[0];
    expect(r).toMatchObject({ vertical: "freight", source_platform: "official_website", category_slug: "livestock-freight", postcode: "2830", source_url: good.source_url });
    expect(r.raw_payload).toMatchObject({ phone: "02 5550 0142", abn: ABN, source_name: "Own website", phone_source_url: good.phone_source_url, entered_via: "rural businesses file (test.csv)" });
    expect(JSON.stringify({ ...r, raw_payload: null })).not.toContain("5550");
  });
  it("refuses what it shouldn't take, and says why", () => {
    expect(why({ summary: "Email bob@example.com" })).toMatch(/email/);
    expect(why({ category_slug: "made-up" })).toMatch(/unknown category/);
    expect(why({ category_slug: "weaners" })).toMatch(/unknown category/);
    expect(why({ category_slug: "constructor" })).toMatch(/unknown category/);
    expect(why({ postcode: "283" })).toMatch(/4 digits/);
    expect(why({ postcode: "2000", suburb: "Sydney" })).toMatch(/Metro/);
    expect(why({ state: "VIC" })).toMatch(/NSW/);
    expect(why({ abn: "12345678901" })).toMatch(/ABN/);
    expect(why({ abn_status: "Cancelled" })).toMatch(/cancelled/);
    expect(why({ confidence: "low" })).toMatch(/review file/);
    expect(why({ source_url: "" })).toMatch(/no page/);
    expect(why({ source_url: "https://www.facebook.com/x" })).toMatch(/don't collect from/);
    expect(why({ phone_source_url: "" })).toMatch(/phone number but no page/);
  });
  it("skips one we have by website, then ABN, then name and postcode", () => {
    const has = (b: object) => plan([good], { ...known, listed: [{ name: "Other", postcode: "2800", website: null, abn: null, ...b }] }).duplicates[0]?.why;
    expect(has({ website: "http://teststock.example/home" })).toMatch(/same website/);
    expect(has({ abn: "51 824 753 556" })).toMatch(/same ABN/);
    expect(has({ name: "TEST stock-carriers", postcode: "2830" })).toMatch(/same name and postcode/);
    expect(has({ name: "Test Stock Carriers", postcode: "2650" })).toBeUndefined();
  });
  it("skips a second copy inside the file", () => {
    const p = plan([good, { ...good, trading_name: "Different Name", abn: "" }]);
    expect(p.records).toHaveLength(1);
    expect(p.duplicates[0]).toMatchObject({ row: 3, why: "row 2 of this file (same website)" });
  });
  it("a Facebook page never makes two businesses the same", () => {
    expect(siteKey("https://www.facebook.com/one")).toBeNull();
    expect(siteKey("teststock.example")).toBe("teststock.example");
    expect(abnKey(ABN)).toBe(ABN);
  });
  it("counts the kinds with no category yet, and turns away the wrong file", () => {
    expect(plan([{ ...good, category_slug: "services-other", proposed_category: "Farrier" }]).proposed).toEqual([["farrier", 1]]);
    expect(planRuralImport("name,postcode\nA,2800", known, "x")).toMatchObject({ ok: false });
    expect(planRuralImport("", known, "x")).toMatchObject({ ok: false });
  });
});
