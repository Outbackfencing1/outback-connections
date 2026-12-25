// lib/ad-click.ts
// Pure, importable anywhere. Google puts a click ID (gclid, or gbraid / wbraid
// on iPhones) on the address when someone taps one of our ads. If they say
// that's OK (components/AdOk.tsx) we keep it in one first-party cookie, and a
// job, quote request or worker profile they add is noted against it
// (lib/ad-results.ts) so Google Ads can be told the ad worked.
//
// No Google script runs on this site. The ad account's Google tag is shared
// with the Outback Fencing shop: it picks up emails, phone numbers and
// addresses typed on the page by itself, and feeds the shop's Analytics.

export const AD_COOKIE = "oc_ad";
/** Google accepts a result up to 90 days after the click. */
export const AD_COOKIE_DAYS = 90;

export const CLICK_PARAMS = ["gclid", "gbraid", "wbraid"] as const;
export type AdClick = { param: (typeof CLICK_PARAMS)[number]; id: string };
export type AdAnswer = { ok: false } | { ok: true; click: AdClick; clickedAt: Date };

const ID = /^[A-Za-z0-9_-]{10,500}$/;

/** The click ID on an address, or null. */
export function adClickFrom(params: URLSearchParams): AdClick | null {
  for (const param of CLICK_PARAMS) {
    const id = params.get(param);
    if (id && ID.test(id)) return { param, id };
  }
  return null;
}

/** "no", or "gclid.<id>.<unix seconds>". */
export function adCookieValue(click: AdClick | null, now: Date): string {
  return click ? `${click.param}.${click.id}.${Math.floor(now.getTime() / 1000)}` : "no";
}

/** Null when we haven't asked yet, or the value isn't one we wrote. */
export function parseAdCookie(raw: string | null | undefined): AdAnswer | null {
  if (raw === "no") return { ok: false };
  const [param, id, at, extra] = (raw ?? "").split(".");
  const click = adClickFrom(new URLSearchParams({ [param]: id ?? "" }));
  if (!click || extra !== undefined || !/^\d{10}$/.test(at ?? "")) return null;
  return { ok: true, click, clickedAt: new Date(Number(at) * 1000) };
}
