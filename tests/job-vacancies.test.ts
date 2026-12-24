import { describe, expect, it } from "vitest";
import { deduplicateDirectoryListings } from "@/lib/directory-records";
import { canEmitJobPostingJsonLd } from "@/lib/work-board";

describe("distinct vacancies are not merged", () => {
  const base = {
    postcode: "2800",
    business_id: "biz-1",
    contact_phone: "0412 345 678",
    category: { slug: "station-hand" },
  };

  it("keeps every job ad from one employer in the same category", () => {
    const rows = [
      { ...base, id: "j1", kind: "job", title: "Station hand" },
      { ...base, id: "j2", kind: "job", title: "Station hand" },
      { ...base, id: "j3", kind: "job", title: "Jackaroo" },
    ];
    const result = deduplicateDirectoryListings(rows);
    expect(result.uniqueListings).toHaveLength(3);
    expect(result.duplicateGroups).toHaveLength(0);
    expect(result.distinctBusinessCount).toBe(3);
  });

  it("keeps every item one seller has for sale", () => {
    const rows = [
      { ...base, id: "f1", kind: "for_sale", title: "Post driver", category: { slug: "machinery" } },
      { ...base, id: "f2", kind: "for_sale", title: "Post driver", category: { slug: "machinery" } },
    ];
    expect(deduplicateDirectoryListings(rows).uniqueListings).toHaveLength(2);
  });

  it("keeps two different service requests from one farmer", () => {
    const rows = [
      { ...base, id: "r1", kind: "service_request", title: "Repair western boundary", category: { slug: "fencing" } },
      { ...base, id: "r2", kind: "service_request", title: "Build cattle yards", category: { slug: "fencing" } },
    ];
    expect(deduplicateDirectoryListings(rows).uniqueListings).toHaveLength(2);
  });

  it("keeps two loads from one person but merges a transport operator imported twice", () => {
    const freight = { ...base, kind: "freight", category: { slug: "livestock-transport" } };
    const loads = [
      { ...freight, id: "l1", title: "Steers to Dubbo", data_source: "manual" },
      { ...freight, id: "l2", title: "Hay to Bourke", data_source: "manual" },
    ];
    const operators = [
      { ...freight, id: "o1", title: "Central West Haulage", data_source: "scraped" },
      { ...freight, id: "o2", title: "Central West Haulage", data_source: "imported" },
    ];
    expect(deduplicateDirectoryListings(loads).uniqueListings).toHaveLength(2);
    expect(deduplicateDirectoryListings(operators).uniqueListings).toHaveLength(1);
  });

  it("shows one record once when two queries both return it", () => {
    const job = { ...base, id: "j1", kind: "job", title: "Station hand" };
    const sale = { ...base, id: "f1", kind: "for_sale", title: "Post driver" };
    const result = deduplicateDirectoryListings([job, sale, { ...job }, { ...sale }]);
    expect(result.uniqueListings.map((r) => r.id)).toEqual(["j1", "f1"]);
    expect(result.duplicateGroups).toHaveLength(0);
  });

  it("still merges duplicate directory profiles", () => {
    const rows = [
      {
        ...base,
        id: "s1",
        kind: "service_offering",
        title: "R and L Harvey Fencing",
        category: { slug: "fencing-contractor" },
      },
      {
        ...base,
        id: "s2",
        kind: "service_offering",
        title: "R&L Harvey Contract Fencing",
        category: { slug: "fencing-contractor" },
      },
    ];
    expect(deduplicateDirectoryListings(rows).uniqueListings).toHaveLength(1);
  });
});

describe("JobPosting JSON-LD is first-party only (AGENTS.md rule 4)", () => {
  it("never for a scraped row, even when it is eligible as a vacancy", () => {
    expect(
      canEmitJobPostingJsonLd({
        dataSource: "scraped",
        isWorkerProfile: false,
        eligibleAsVacancy: true,
      })
    ).toBe(false);
  });

  it("never for a worker profile or an ineligible row", () => {
    expect(
      canEmitJobPostingJsonLd({
        dataSource: "manual",
        isWorkerProfile: true,
        eligibleAsVacancy: true,
      })
    ).toBe(false);
    expect(
      canEmitJobPostingJsonLd({
        dataSource: "manual",
        isWorkerProfile: false,
        eligibleAsVacancy: false,
      })
    ).toBe(false);
  });

  it("yes for an eligible first-party job ad", () => {
    expect(
      canEmitJobPostingJsonLd({
        dataSource: "manual",
        isWorkerProfile: false,
        eligibleAsVacancy: true,
      })
    ).toBe(true);
  });
});
