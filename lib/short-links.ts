// lib/short-links.ts
// The short URLs printed as QR codes on box / order inserts:
//   outbackconnections.com.au/job     -> the no-login fencing job form
//   outbackconnections.com.au/fencer  -> the contractor door (sign up / claim)
// Pure, so the targets are tested. The routes are app/job/route.ts and
// app/fencer/route.ts (307, so a target can change without browsers
// caching a permanent redirect).
//
// Attribution: a printed URL with its own utm_ tags (e.g. a different
// campaign per print run: /job?utm_campaign=autumn_2027) keeps them; a bare
// /job or /fencer gets the insert defaults below. Other query params are
// dropped, so the short URL can't be used to inject anything into the form.
import { pickUtm, utmWithDefaults, UTM_KEYS } from "./utm";

export type ShortLinkKey = "job" | "fencer";

export const FENCING_JOB_FORM = "/post/service/request";
export const CONTRACTOR_DOOR = "/for-contractors";

const SHORT_LINKS: Record<
  ShortLinkKey,
  { path: string; query: Record<string, string>; defaults: { utm_source: string; utm_medium: string; utm_campaign: string } }
> = {
  job: {
    path: FENCING_JOB_FORM,
    query: { category: "fencing-contractor" },
    defaults: { utm_source: "order_insert", utm_medium: "qr", utm_campaign: "insert_job" },
  },
  fencer: {
    path: CONTRACTOR_DOOR,
    query: {},
    defaults: { utm_source: "order_insert", utm_medium: "qr", utm_campaign: "insert_fencer" },
  },
};

/** Path + query (no origin) the short link sends a visitor to. */
export function shortLinkTarget(key: ShortLinkKey, incoming: URLSearchParams): string {
  const link = SHORT_LINKS[key];
  const utm = utmWithDefaults(pickUtm(incoming), link.defaults);
  const sp = new URLSearchParams(link.query);
  for (const k of UTM_KEYS) if (utm[k]) sp.set(k, utm[k] as string);
  const qs = sp.toString();
  return qs ? `${link.path}?${qs}` : link.path;
}
