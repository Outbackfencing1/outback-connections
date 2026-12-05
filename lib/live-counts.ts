// lib/live-counts.ts
// How many active, unexpired listings a browse page has, for noindex
// decisions in generateMetadata. Returns null on any error so a database
// blip never noindexes a real page (see browseRobots in lib/seo.ts).
// Counted from the one site-wide cache in lib/category-counts.ts, with the
// same per-board rules, so it always agrees with the sidebars and home page.
import { countMatching } from "./category-counts";

export async function liveListingCount(filter: {
  kinds: string[];
  categoryId?: string;
  /** Limit to these postcodes (a region page). */
  postcodes?: string[];
}): Promise<number | null> {
  try {
    return await countMatching(filter);
  } catch {
    return null;
  }
}
