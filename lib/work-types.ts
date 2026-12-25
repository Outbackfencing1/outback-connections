// lib/work-types.ts
// The kinds of rural work somebody can ask for or offer, in plain words, and
// which directory categories each one covers. Pure, importable anywhere.
// The slugs are also in the check on fencing_jobs.work (any_rural_job.sql).

export const FENCING_WORK = "fencing";
export const OTHER_WORK = "other";

type WorkType = {
  slug: string;
  /** On a button. */
  label: string;
  /** In a sentence: "I'm after someone for ___". */
  phrase: string;
  /** Listings that do this work. The first is where someone adding themselves goes. */
  categories: readonly string[];
  /** An example of what to write. */
  example: string;
};

export const WORK_TYPES = [
  { slug: FENCING_WORK, label: "Fencing", phrase: "fencing", categories: ["fencing-contractor"], example: "" },
  { slug: "earthworks", label: "Dams, roads and earthmoving", phrase: "earthmoving", categories: ["service-earthworks"], example: "Clean out two dams and grade 1 km of track." },
  { slug: "shearing", label: "Shearing and crutching", phrase: "shearing", categories: ["shearing-team"], example: "Shear 600 Merino ewes, four-stand shed." },
  { slug: "stock_work", label: "Mustering and stock work", phrase: "stock work", categories: ["livestock-specialist"], example: "Mark 300 lambs, yards and cradle here." },
  { slug: "cropping", label: "Harvest, sowing and baling", phrase: "cropping work", categories: ["contract-cropping", "seed-fertilizer-spreading"], example: "Cut, rake and bale 40 ha of lucerne." },
  { slug: "spraying", label: "Spraying, weeds and pests", phrase: "spraying", categories: ["spraying-weed-pest", "drone-services", "fixed-wing-ag", "helicopter-services"], example: "Spray blackberries on about 15 ha of hills." },
  { slug: "stock_transport", label: "Carting stock", phrase: "stock carting", categories: ["services-other", "livestock-freight"], example: "40 weaners to the Dubbo sale on Thursday." },
  { slug: "transport", label: "Carting hay, grain or machinery", phrase: "carting", categories: ["services-other", "hay-freight", "grain-freight", "machinery-freight", "fuel-water-freight", "general-rural-freight", "refrigerated-freight", "freight-other"], example: "28 round bales from Cowra to Molong." },
  { slug: "water", label: "Bores, pumps and tanks", phrase: "water work", categories: ["bore-pump-water"], example: "Bore pump has stopped, about 60 m deep." },
  { slug: "building", label: "Sheds and building", phrase: "building work", categories: ["building-shed"], example: "Put up a 12 by 9 m kit shed, slab is down." },
  { slug: "welding", label: "Welding and steel", phrase: "welding", categories: ["welding-fabrication"], example: "Fix a cracked loading ramp on site." },
  { slug: "mechanic", label: "Machinery repairs", phrase: "machinery repairs", categories: ["mobile-diesel-mechanic", "ag-machinery-repair", "truck-tyre-specialty"], example: "Tractor won't start, about 20 minutes out of town." },
  { slug: "trades", label: "Electrician, plumber or fridges", phrase: "trade work", categories: ["rural-electrical", "rural-plumbing", "refrigeration"], example: "Run power to a new pump shed." },
  { slug: "farm_hand", label: "Farm hand or labourer", phrase: "farm work", categories: ["farm-hand"], example: "Two weeks of general farm work, room available." },
  { slug: OTHER_WORK, label: "Something else", phrase: "a job", categories: ["services-other"], example: "Say what needs doing." },
] as const satisfies readonly WorkType[];

export type WorkSlug = (typeof WORK_TYPES)[number]["slug"];

const BY_SLUG = new Map<string, WorkType & { slug: WorkSlug }>(WORK_TYPES.map((w) => [w.slug, w]));

export function isWork(v: unknown): v is WorkSlug {
  return typeof v === "string" && BY_SLUG.has(v);
}
/** Anything unknown reads as "something else". */
export const workType = (slug: string | null | undefined): WorkType & { slug: WorkSlug } =>
  BY_SLUG.get(slug ?? FENCING_WORK) ?? BY_SLUG.get(OTHER_WORK)!;

export const workLabel = (slug: string): string => workType(slug).label;
export const isFencingWork = (slug: string | null | undefined): boolean => (slug ?? FENCING_WORK) === FENCING_WORK;

/**
 * The work a listing in this category does. Shops, dealers and anything without
 * its own kind come under "something else": a farmer can still ask that one.
 */
export function workForCategory(category: string | null | undefined): WorkSlug {
  const found = WORK_TYPES.find((w) => category && category !== "services-other" && (w.categories as readonly string[]).includes(category));
  return found?.slug ?? OTHER_WORK;
}

/**
 * Categories whose listings can be offered for this work without the person
 * having told us. "Other rural service" says nothing about what they do, so
 * nobody is ever guessed from it.
 */
export const matchCategories = (slug: string): string[] => workType(slug).categories.filter((c) => c !== "services-other");
