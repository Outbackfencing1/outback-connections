// lib/directory-renewal.ts — rules for keeping unclaimed directory entries
// showing. Pure helpers; the reads and writes are in
// app/dashboard/admin/expiring.
//
// AGENTS.md rule 5: a scraped entry stays up only because a person looked at
// its source again. Nothing here renews on its own, and there is deliberately
// no "tick everything" control.

/** How long a checked entry stays up before it needs another look. */
export const RENEW_DAYS = 180;
/** How far ahead the staff page looks for entries about to drop off. */
export const EXPIRING_WINDOW_DAYS = 45;
/** Most entries one save can cover. One page of the list. */
export const MAX_PER_SAVE = 25;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Outreach statuses that keep an entry off the renewal list. Someone who said
 * "remove me" must never be put back up or rung from here.
 */
export const NEVER_RENEW_STATUSES = ["do_not_contact", "invalid_duplicate"];
/** Statuses where the entry may stay up but nobody should ring. */
export const NO_CALL_STATUSES = [...NEVER_RENEW_STATUSES, "not_interested"];

/**
 * One key per place we found a business. The ingest stores yellow_pages
 * entries as "web" and treats the two as the same source.
 */
export function sourceKey(platform: unknown, externalId: unknown): string {
  const p = String(platform ?? "");
  return `${p === "yellow_pages" ? "web" : p}|${String(externalId ?? "")}`;
}

/**
 * One key per business name and district, however it's written. The same rule
 * as ingest_scraped_business(): a business found on two sites is two records,
 * and only the name and postcode tie them together. Null when either is missing.
 */
export function nameKey(name: unknown, postcode: unknown): string | null {
  const plain = String(name ?? "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
  return plain && postcode ? `${plain}|${String(postcode)}` : null;
}

const CHECK_NOTE_PREFIX = "Directory check:";

/** The staff-only history line for a check. */
export function directoryCheckNote(text: string): string {
  return `${CHECK_NOTE_PREFIX} ${text}`;
}

/** Looking at a web page isn't outreach, so scoreboards leave these lines out. */
export function isDirectoryCheckNote(note: string | null | undefined): boolean {
  return !!note && note.startsWith(CHECK_NOTE_PREFIX);
}

export type CheckResult = "trading" | "not_found";

export const EXPIRING_VIEWS = [
  { slug: "soon", label: "Expiring soon" },
  { slug: "dropped", label: "Already dropped off" },
  { slug: "unconfirmed", label: "Couldn't confirm" },
] as const;

export type ExpiringView = (typeof EXPIRING_VIEWS)[number]["slug"];

export function parseExpiringView(raw: string | null | undefined): ExpiringView {
  return EXPIRING_VIEWS.find((v) => v.slug === raw)?.slug ?? "soon";
}

/**
 * The page of the list to show. Entries leave the list as they're saved, so a
 * page past the end falls back to the last one that has entries.
 */
export function pageWithin(raw: string | null | undefined, total: number): number {
  const lastPage = Math.max(1, Math.ceil(total / MAX_PER_SAVE));
  const asked = Number.parseInt(raw ?? "", 10) || 1;
  return Math.min(Math.max(1, asked), lastPage);
}

export type RenewableRow = {
  data_source: string | null;
  source_platform: string | null;
  user_id: string | null;
  status: string;
  under_review: boolean | null;
  flag_count: number | null;
  canonical_listing_id: string | null;
  business: { claim_status: string | null; status: string | null } | null;
  outreach_status?: string | null;
};

/**
 * Why an entry can't be renewed from the staff page, or null when it can.
 * Checked again on the server at save time, so a claim, a flag or a takedown
 * that lands while the page is open always wins.
 */
export function renewalBlocker(row: RenewableRow): string | null {
  if (row.data_source !== "scraped" || row.user_id) return "It belongs to a member now.";
  if (row.source_platform === "adzuna") return "Adzuna job ads aren't renewed by hand.";
  if (row.status !== "active" && row.status !== "expired") return "It has been taken down.";
  if (row.under_review || (row.flag_count ?? 0) > 0) return "Someone has flagged it for review.";
  if (row.canonical_listing_id) return "It's a duplicate of another entry.";
  if (!row.business || row.business.status !== "active") return "The business is hidden.";
  if (row.business.claim_status !== "unclaimed") return "The owner has claimed it.";
  if (row.outreach_status === "do_not_contact") return "The business asked not to be contacted.";
  if (row.outreach_status === "invalid_duplicate") return "It's marked invalid or a duplicate.";
  return null;
}

export function renewedUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + RENEW_DAYS * DAY_MS);
}

export function expiringCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() + EXPIRING_WINDOW_DAYS * DAY_MS);
}

/** "Drops off in 2 days", "Dropped off 5 days ago". Whole days, rounded down. */
export function expiryLine(expiresAt: string, now: Date = new Date()): string {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (Number.isNaN(ms)) return "Expiry date unknown";
  const days = Math.floor(Math.abs(ms) / DAY_MS);
  const count = `${days} day${days === 1 ? "" : "s"}`;
  if (ms > 0) return days === 0 ? "Drops off within a day" : `Drops off in ${count}`;
  return days === 0 ? "Dropped off today" : `Dropped off ${count} ago`;
}

function asRecord(metadata: unknown): Record<string, unknown> {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : {};
}

/** True while "Couldn't confirm" is the latest answer for an entry. */
export function isUnconfirmed(metadata: unknown): boolean {
  return asRecord(metadata).last_check_result === "not_found";
}

/**
 * What to put right after an import or re-add has refreshed an entry, or null
 * when nothing needs changing. A renewal keeps its later date. "Couldn't
 * confirm" is cleared, because someone has now seen the business again.
 */
export function afterRefresh(
  metadata: unknown,
  expiresAt: string
): Record<string, unknown> | null {
  const meta = asRecord(metadata);
  if (meta.last_check_result === "not_found") {
    const rest = { ...meta };
    delete rest.last_check_result;
    return { metadata: rest };
  }
  const checkedAt = new Date(String(meta.last_checked_at ?? ""));
  if (meta.last_check_result !== "trading" || Number.isNaN(checkedAt.getTime())) return null;
  const keepUntil = renewedUntil(checkedAt);
  return keepUntil.getTime() > new Date(expiresAt).getTime()
    ? { expires_at: keepUntil.toISOString() }
    : null;
}

/**
 * The columns to write once a person has checked an entry. "Couldn't confirm"
 * takes nothing down: it only records the check, so the entry lapses on its
 * own date and leaves the to-do list.
 */
export function checkedListingUpdate(
  result: CheckResult,
  metadata: unknown,
  now: Date = new Date()
): Record<string, unknown> {
  const nextMeta = {
    ...asRecord(metadata),
    last_checked_at: now.toISOString(),
    last_check_result: result,
  };
  if (result === "not_found") return { metadata: nextMeta };
  return {
    metadata: nextMeta,
    status: "active",
    expires_at: renewedUntil(now).toISOString(),
    scraped_at: now.toISOString(),
    freshness_status: "fresh",
  };
}
