// lib/fencer-duplicates.ts
// The same fencer is sometimes listed twice, found on two sites. Show them once.
import { deduplicateDirectoryListings, type DedupeListingCandidate } from "@/lib/directory-records";

/**
 * Drops repeat listings of one business. The usual pick is the strongest listing,
 * but a confirmed fencer always wins: their card shows, and the copies don't.
 */
export function oncePerFencer<T extends DedupeListingCandidate & { id: string }>(
  rows: readonly T[],
  confirmedIds: ReadonlySet<string>
): T[] {
  const { duplicateGroups } = deduplicateDirectoryListings(rows);
  const hidden = new Set<string>();
  for (const { canonical, duplicates } of duplicateGroups) {
    const same = [canonical, ...duplicates];
    const keep = same.some((r) => confirmedIds.has(r.id))
      ? (r: T) => confirmedIds.has(r.id)
      : (r: T) => r === canonical;
    for (const r of same) if (!keep(r)) hidden.add(r.id);
  }
  return rows.filter((r) => !hidden.has(r.id));
}
