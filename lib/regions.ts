// lib/regions.ts
// Postcode -> region lookups from the public `regions` table (postcode, state,
// lga, region_name), with authoritative Central West NSW corrections so towns
// like Molong (2866), Blayney (2799), Millthorpe (2798), and Canowindra (2804)
// group cleanly with Orange rather than Dubbo, and Mudgee (2850) groups with
// Lithgow - Mudgee rather than Upper Hunter.
import { unstable_cache } from "next/cache";
import { createAnonClient } from "./supabase/anon";

export type Region = { region_name: string; state: string };
export type RegionWithPostcodes = Region & { postcodes: string[] };

// Authoritative overrides where the seeded ABS `regions` lookup misplaces a
// rural postcode into the wrong neighbouring region.
export const POSTCODE_REGION_OVERRIDES: Readonly<Record<string, Region>> = {
  // Orange & Cabonne / Blayney district
  "2800": { region_name: "Orange", state: "NSW" },
  "2866": { region_name: "Orange", state: "NSW" }, // Molong
  "2864": { region_name: "Orange", state: "NSW" }, // Cudal
  "2865": { region_name: "Orange", state: "NSW" }, // Manildra
  "2867": { region_name: "Orange", state: "NSW" }, // Cumnock
  "2868": { region_name: "Orange", state: "NSW" }, // Yeoval
  "2798": { region_name: "Orange", state: "NSW" }, // Millthorpe
  "2799": { region_name: "Orange", state: "NSW" }, // Blayney
  "2791": { region_name: "Orange", state: "NSW" }, // Carcoar
  "2804": { region_name: "Orange", state: "NSW" }, // Canowindra
  "2805": { region_name: "Orange", state: "NSW" }, // Gooloogong
  "2806": { region_name: "Orange", state: "NSW" }, // Eugowra
  // Bathurst & Oberon
  "2795": { region_name: "Bathurst", state: "NSW" },
  "2787": { region_name: "Bathurst", state: "NSW" },
  // Mudgee & Mid-Western
  "2850": { region_name: "Lithgow - Mudgee", state: "NSW" },
  "2852": { region_name: "Lithgow - Mudgee", state: "NSW" },
  "2849": { region_name: "Lithgow - Mudgee", state: "NSW" },
  "2848": { region_name: "Lithgow - Mudgee", state: "NSW" },
  // Lachlan Valley (Parkes, Forbes, Cowra, Grenfell, Condobolin)
  "2870": { region_name: "Lachlan Valley", state: "NSW" },
  "2871": { region_name: "Lachlan Valley", state: "NSW" },
  "2794": { region_name: "Lachlan Valley", state: "NSW" },
  "2810": { region_name: "Lachlan Valley", state: "NSW" },
  "2877": { region_name: "Lachlan Valley", state: "NSW" },
  // Dubbo & Macquarie Valley
  "2830": { region_name: "Dubbo", state: "NSW" },
  "2820": { region_name: "Dubbo", state: "NSW" },
  "2821": { region_name: "Dubbo", state: "NSW" },
  "2827": { region_name: "Dubbo", state: "NSW" },
};

export function regionSlug(regionName: string, state: string): string {
  const base = regionName
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base}-${state.toLowerCase()}`;
}

export function regionLabel(r: Region): string {
  return `${r.region_name}, ${r.state}`;
}

async function fetchRegionsForState(
  state: string
): Promise<{ postcode: string; region_name: string }[]> {
  const sb = createAnonClient();
  const { data, error } = await sb
    .from("regions")
    .select("postcode, region_name")
    .eq("state", state)
    .not("region_name", "is", null)
    .limit(5000);
  if (error) {
    console.error("[regions] fetch failed:", error.message);
    return [];
  }
  const byPostcode = new Map<string, string>();
  for (const r of (data ?? []) as { postcode: string; region_name: string }[]) {
    if (!byPostcode.has(r.postcode)) {
      byPostcode.set(r.postcode, r.region_name);
    }
  }
  for (const [pc, ov] of Object.entries(POSTCODE_REGION_OVERRIDES)) {
    if (ov.state === state.toUpperCase()) {
      byPostcode.set(pc, ov.region_name);
    }
  }
  return Array.from(byPostcode.entries()).map(([postcode, region_name]) => ({
    postcode,
    region_name,
  }));
}

const getRegionsForState = unstable_cache(
  fetchRegionsForState,
  ["regions-by-state-v2"],
  {
    revalidate: 60 * 60 * 24,
  }
);

/** Resolve a slug like "orange-nsw" to its region + postcodes, or null. */
export async function getRegionBySlug(
  slug: string
): Promise<RegionWithPostcodes | null> {
  const m = /^(.+)-([a-z]{2,3})$/.exec(slug);
  if (!m) return null;
  const state = m[2].toUpperCase();
  const rows = await getRegionsForState(state);
  const postcodes: string[] = [];
  let name: string | null = null;
  for (const r of rows) {
    if (regionSlug(r.region_name, state) === slug) {
      name = r.region_name;
      postcodes.push(r.postcode);
    }
  }
  if (!name || postcodes.length === 0) return null;
  return { region_name: name, state, postcodes: Array.from(new Set(postcodes)) };
}

/** Map a set of postcodes (any state) to their region. Unknown postcodes are omitted. */
export async function regionsForPostcodes(
  postcodes: string[]
): Promise<Map<string, Region>> {
  const out = new Map<string, Region>();
  const wanted = Array.from(new Set(postcodes.filter((p) => /^[0-9]{4}$/.test(p))));
  if (wanted.length === 0) return out;

  const needDb: string[] = [];
  for (const pc of wanted) {
    const ov = POSTCODE_REGION_OVERRIDES[pc];
    if (ov) out.set(pc, ov);
    else needDb.push(pc);
  }

  if (needDb.length > 0) {
    const sb = createAnonClient();
    const { data } = await sb
      .from("regions")
      .select("postcode, state, region_name")
      .in("postcode", needDb)
      .not("region_name", "is", null)
      .limit(5000);
    for (const r of (data ?? []) as {
      postcode: string;
      state: string;
      region_name: string;
    }[]) {
      if (!out.has(r.postcode)) {
        out.set(r.postcode, { region_name: r.region_name, state: r.state });
      }
    }
  }
  return out;
}

/** Group listing postcodes into regions with counts, biggest first. */
export async function regionCounts(
  postcodes: string[]
): Promise<Array<Region & { slug: string; count: number }>> {
  const map = await regionsForPostcodes(postcodes);
  const counts = new Map<string, Region & { slug: string; count: number }>();
  for (const p of postcodes) {
    const r = map.get(p);
    if (!r) continue;
    const slug = regionSlug(r.region_name, r.state);
    const cur = counts.get(slug);
    if (cur) cur.count += 1;
    else counts.set(slug, { ...r, slug, count: 1 });
  }
  return Array.from(counts.values()).sort(
    (a, b) => b.count - a.count || a.region_name.localeCompare(b.region_name, "en-AU")
  );
}
