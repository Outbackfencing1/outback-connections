// lib/listing-expiry.ts
// A listed business stays up until someone claims it (Josh, 25 Dec 2026).
// expires_at can't be empty, so "no end date" is this far-off date, set by the
// trigger in unclaimed_profiles_stay_up.sql, and for carriers in
// listed_carriers_stay_up.sql. Nobody should ever read it.

export const NO_END_DATE = "2099-12-31T00:00:00.000Z";

/** True for a listing with no end date. */
export function staysUp(expiresAt: string | null | undefined): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() >= Date.parse("2099-01-01T00:00:00Z");
}

/** "Expires 28/03/2027", or null when there's no date to show. */
export function expiryText(expiresAt: string, past = false): string | null {
  if (staysUp(expiresAt)) return null;
  return `${past ? "Expired" : "Expires"} ${new Date(expiresAt).toLocaleDateString("en-AU")}`;
}
