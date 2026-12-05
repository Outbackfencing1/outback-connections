import { describe, expect, it, vi } from "vitest";

// The module wraps its fetch in next/cache; the pure counting is what we test.
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => ({}) }));

import { boardForKind, countBoards, selectPostcodes, tallyTags, type CountRow } from "@/lib/category-counts";

const SVC = "cat-fencing";
const SVC2 = "cat-bore";
const JOBCAT = "cat-station-hand";

// Mirrors live on 5 Dec 2026 in miniature: offerings in two service
// categories, a scraped job filed under a SERVICES category, real jobs,
// freight, sale, and one metro-postcode offering.
const rows: CountRow[] = [
  ["service_offering", SVC, "2850", true],
  ["service_offering", SVC, "2850", true],
  ["service_offering", SVC, "2795", true],
  ["service_offering", SVC2, "2800", true],
  ["service_offering", SVC, "2000", false], // Sydney CBD: not on the services board
  ["service_request", SVC, "2830", true],
  ["job", JOBCAT, "2820", true],
  ["job", JOBCAT, "2821", true],
  ["job", SVC, "2850", true], // the row that made /jobs say 3 while listing 4
  ["freight", "cat-freight", "2650", true],
  ["for_sale", "cat-hay", "2340", true],
];

describe("countBoards", () => {
  const c = countBoards(rows);

  it("counts a row on the board for its kind, whatever its category", () => {
    expect(c.jobs.total).toBe(3);
    expect(c.jobs.byCategory[SVC]).toBe(1);
    // the dropdown (byCategory) adds up to the board total
    const sum = Object.values(c.jobs.byCategory).reduce((a, b) => a + b, 0);
    expect(sum).toBe(c.jobs.total);
  });

  it("applies the rural filter to services only (as the services pages do)", () => {
    expect(c.services.total).toBe(5);
    expect(c.services.byKind).toEqual({ service_offering: 4, service_request: 1 });
  });

  it("makes the home page total the sum of the boards", () => {
    expect(c.total).toBe(c.services.total + c.jobs.total + c.freight.total + c.sale.total);
    expect(c.total).toBe(10);
  });

  it("gives contractors listed and postcodes covered from the same rows", () => {
    expect(c.contractors).toBe(4);
    expect(c.contractorPostcodes).toBe(3); // 2850, 2795, 2800
  });

  it("category counts on every board add up to its total", () => {
    for (const b of ["services", "jobs", "freight", "sale"] as const) {
      const sum = Object.values(c[b].byCategory).reduce((a, x) => a + x, 0);
      expect(sum).toBe(c[b].total);
    }
  });
});

describe("selectPostcodes", () => {
  it("returns one postcode per live row, so region chips add up to the count", () => {
    expect(selectPostcodes(rows, { kinds: ["service_offering"], categoryId: SVC })).toEqual(["2850", "2850", "2795"]);
    expect(selectPostcodes(rows, { kinds: ["job"] })).toHaveLength(3);
    expect(selectPostcodes(rows, { kinds: ["service_offering", "service_request"], postcodes: ["2850"] })).toHaveLength(2);
  });
});

describe("boardForKind", () => {
  it("maps every listing kind to one board", () => {
    expect(boardForKind("service_offering")).toBe("services");
    expect(boardForKind("service_request")).toBe("services");
    expect(boardForKind("job")).toBe("jobs");
    expect(boardForKind("freight")).toBe("freight");
    expect(boardForKind("for_sale")).toBe("sale");
    expect(boardForKind("nope")).toBeNull();
  });
});

describe("tallyTags", () => {
  it("counts each ticket once per job and each sale type", () => {
    const t = tallyTags(
      [{ tickets: ["mc_licence", "mc_licence", "fencing"] }, { tickets: ["fencing"] }, { tickets: null }],
      [{ sub_category: "lucerne-hay" }, { sub_category: "" }, { sub_category: "lucerne-hay" }]
    );
    expect(t.tickets).toEqual({ mc_licence: 1, fencing: 2 });
    expect(t.saleTypes).toEqual({ "lucerne-hay": 2 });
  });
});
