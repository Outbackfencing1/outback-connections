// lib/utm.ts
// Campaign tags (utm_source / utm_medium / utm_campaign) for ads and the QR
// codes on order inserts. Pure, importable anywhere.
//
// How a tag travels: the landing URL carries it; the form pages render it into
// hidden inputs (works without JavaScript); components/UtmCapture.tsx keeps
// the last tagged landing in this tab's sessionStorage so a visitor who lands
// on the home page and clicks through still carries it into the form. The
// server re-cleans everything with cleanTag() (no emails or phone numbers
// survive) before it is saved with a job post or a contractor sign-up.
import { cleanTag } from "./visit-sources";

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
export type UtmKey = (typeof UTM_KEYS)[number];
export type Utm = Partial<Record<UtmKey, string>>;

/** sessionStorage key used by UtmCapture / UtmFields. */
export const UTM_STORAGE_KEY = "oc_utm";

type ParamSource =
  | URLSearchParams
  | FormData
  | Record<string, string | string[] | undefined | null>;

function read(src: ParamSource, key: string): unknown {
  if (src instanceof URLSearchParams || (typeof FormData !== "undefined" && src instanceof FormData)) {
    return src.get(key);
  }
  const v = (src as Record<string, unknown>)[key];
  return Array.isArray(v) ? v[0] : v;
}

/** The cleaned tags present in a query string, form or plain object. */
export function pickUtm(src: ParamSource | null | undefined): Utm {
  const out: Utm = {};
  if (!src) return out;
  for (const k of UTM_KEYS) {
    const v = cleanTag(read(src, k));
    if (v) out[k] = v;
  }
  return out;
}

export function hasUtm(u: Utm | null | undefined): boolean {
  return !!u && UTM_KEYS.some((k) => !!u[k]);
}

/** Parse what UtmCapture stored; anything odd gives {}. */
export function parseStoredUtm(raw: string | null | undefined): Utm {
  if (!raw || raw.length > 1000) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object") return {};
    return pickUtm(obj as Record<string, string>);
  } catch {
    return {};
  }
}

/**
 * Query string for an internal link that should carry the tags along, e.g.
 * the home page hero buttons. Returns "" when there's nothing to carry.
 */
export function utmQuery(u: Utm, existing?: Record<string, string>): string {
  const sp = new URLSearchParams(existing ?? {});
  for (const k of UTM_KEYS) if (u[k]) sp.set(k, u[k] as string);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/**
 * The QR short routes (/job, /fencer): keep any tags the printed URL already
 * has; when it has none, apply the defaults so insert scans are attributed.
 * Never mixes the two (a partial set from the URL wins outright).
 */
export function utmWithDefaults(incoming: Utm, defaults: Required<Utm>): Utm {
  return hasUtm(incoming) ? incoming : { ...defaults };
}
