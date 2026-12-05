// lib/format.ts — small text + date helpers used across browse + detail pages.

export function relativeTime(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diffMs = Date.now() - d.getTime();
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

/**
 * Verb for a listing's timestamp: "Posted" everywhere, on every card and
 * detail page (Dec 2026 decision: one consistent word). Honesty for rows we
 * found online is carried by the Unclaimed badge, the "found online" notice
 * and the hover text from postedTitle(), never by this verb alone.
 * The argument is kept so callers don't change if the wording ever splits again.
 */
export function postedVerb(_dataSource?: string | null): "Posted" {
  return "Posted";
}

/** "2 Dec 2026", in Australian (Sydney) time, for hover text and detail pages. */
export function absoluteDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Australia/Sydney",
  });
}

/**
 * Hover text for a "Posted 3 days ago" stamp: the exact date, and for a row
 * we found online, that it was found online (so the stamp never reads as the
 * business posting it).
 */
export function postedTitle(date: string | Date, dataSource?: string | null): string {
  const when = absoluteDate(date);
  return dataSource === "scraped" || dataSource === "imported"
    ? `Posted on Outback Connections ${when} (found online, not posted by the business)`
    : `Posted ${when}`;
}

export function teaser(text: string, max = 120): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 60 ? cut.slice(0, lastSpace) : cut) + "…";
}

export function listingHref(kind: string, slug: string): string {
  if (kind === "job") return `/jobs/${slug}`;
  if (kind === "freight") return `/freight/${slug}`;
  if (kind === "for_sale") return `/sale/${slug}`;
  return `/services/listing/${slug}`;
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case "job":
      return "Job";
    case "freight":
      return "Freight";
    case "service_offering":
      return "Service offering";
    case "service_request":
      return "Service request";
    case "for_sale":
      return "For sale";
    default:
      return kind;
  }
}
