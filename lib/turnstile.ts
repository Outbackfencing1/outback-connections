// lib/turnstile.ts
// Cloudflare Turnstile (invisible bot check) for the no-login job forms.
//
// Two env vars switch it on, both from the Cloudflare dashboard (Turnstile ->
// Add widget -> Widget mode "Invisible", hostname outbackconnections.com.au):
//   NEXT_PUBLIC_TURNSTILE_SITE_KEY  (public, rendered into the page)
//   TURNSTILE_SECRET_KEY            (server only)
// With neither set the check is skipped and the honeypot, the time trap and
// the per-IP limit still apply; production logs a warning on every post so
// the gap is visible. With only one set we fail CLOSED, because that is a
// misconfiguration, not a choice.
//
// A failed or missing token from a real browser is rejected. A Cloudflare
// outage (network error, 5xx, timeout) is let through and logged: a farmer
// shouldn't lose a job post because a third party is down, and the other
// checks still apply.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const TURNSTILE_FIELD = "cf-turnstile-response";

export function turnstileSiteKey(): string | null {
  const k = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  return k ? k : null;
}

export type TurnstileOutcome =
  | { ok: true; checked: true }
  | { ok: true; checked: false; reason: "not_configured" | "unavailable" }
  | { ok: false; reason: "missing_token" | "rejected" | "misconfigured" };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export async function verifyTurnstile(
  token: unknown,
  ip: string | null,
  deps: { fetch?: FetchLike; secret?: string | null; siteKey?: string | null; timeoutMs?: number } = {}
): Promise<TurnstileOutcome> {
  const secret = deps.secret !== undefined ? deps.secret : process.env.TURNSTILE_SECRET_KEY?.trim() || null;
  const siteKey = deps.siteKey !== undefined ? deps.siteKey : turnstileSiteKey();

  if (!secret && !siteKey) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[turnstile] not configured: posting without the bot check");
    }
    return { ok: true, checked: false, reason: "not_configured" };
  }
  if (!secret || !siteKey) {
    console.error("[turnstile] only one of NEXT_PUBLIC_TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY is set");
    return { ok: false, reason: "misconfigured" };
  }
  if (typeof token !== "string" || token.trim() === "" || token.length > 4096) {
    return { ok: false, reason: "missing_token" };
  }

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  const doFetch: FetchLike = deps.fetch ?? ((u, i) => fetch(u, i));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 5000);
  try {
    const res = await doFetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error(`[turnstile] siteverify HTTP ${res.status}; letting the post through`);
      return { ok: true, checked: false, reason: "unavailable" };
    }
    const json = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (json.success === true) return { ok: true, checked: true };
    const codes = json["error-codes"] ?? [];
    if (codes.includes("internal-error")) {
      console.error("[turnstile] Cloudflare internal-error; letting the post through");
      return { ok: true, checked: false, reason: "unavailable" };
    }
    if (codes.includes("invalid-input-secret") || codes.includes("missing-input-secret")) {
      console.error("[turnstile] secret rejected by Cloudflare:", codes.join(","));
      return { ok: false, reason: "misconfigured" };
    }
    return { ok: false, reason: "rejected" };
  } catch (e) {
    console.error("[turnstile] siteverify failed; letting the post through:", (e as Error).message);
    return { ok: true, checked: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
