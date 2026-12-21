// lib/fencer-store.ts
// Reads for confirmed fencers. The tables come from two migrations that may not
// have been run yet (supabase/migrations/_drafts/confirmed_fencers.sql and
// fencing_jobs_and_texts.sql). Until then a read means "nobody confirmed yet",
// never an error page.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FencerCard, MatchCandidate } from "@/lib/fencers";
import { isPracticeMode } from "@/lib/practice-mode";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";

type DbError = { code?: string; message: string } | null | undefined;

/** The table or function isn't there: the database step hasn't been run. */
export function isMissingTable(error: DbError): boolean {
  return !!error && ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "");
}

const CONFIRMED_COLUMNS = `listing_id, confirmed_on, skills, base_postcode, travel_km, taking_work,
  booked_until, public_phone, photo_urls,
  listing:listings!inner(title, slug, postcode, state, status, expires_at, business_id, business:businesses(suburb))`;

type Joined = Omit<FencerCard, "title" | "slug" | "suburb" | "postcode" | "state"> & {
  listing: unknown;
};

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

function toCard(row: Joined): (FencerCard & { live: boolean }) | null {
  const l = first(row.listing) as {
    title: string;
    slug: string;
    postcode: string;
    state: string | null;
    status: string;
    expires_at: string;
    business: { suburb: string | null } | { suburb: string | null }[] | null;
  } | null;
  if (!l) return null;
  const { listing: _listing, ...rest } = row;
  void _listing;
  return {
    ...rest,
    skills: rest.skills ?? [],
    photo_urls: rest.photo_urls ?? [],
    title: l.title,
    slug: l.slug,
    postcode: l.postcode,
    state: l.state,
    suburb: first(l.business)?.suburb ?? null,
    live: l.status === "active" && new Date(l.expires_at) > new Date(),
  };
}

/** Every confirmed fencer whose listing is up. Practice mode returns samples. */
export async function confirmedCards(client: SupabaseClient): Promise<FencerCard[]> {
  if (isPracticeMode()) return [...SAMPLE_FENCERS];
  const { data, error } = await client.from("confirmed_fencers").select(CONFIRMED_COLUMNS).limit(500);
  if (error) {
    if (!isMissingTable(error)) console.error("[fencers] confirmed list failed:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as Joined[])
    .map(toCard)
    .filter((c): c is FencerCard & { live: boolean } => !!c && c.live);
}

/** One listing's confirmation, or null. */
export async function confirmedFor(client: SupabaseClient, listingId: string): Promise<FencerCard | null> {
  if (isPracticeMode()) return null;
  const { data, error } = await client
    .from("confirmed_fencers")
    .select(CONFIRMED_COLUMNS)
    .eq("listing_id", listingId)
    .maybeSingle();
  if (error && !isMissingTable(error)) console.error("[fencers] confirmation lookup failed:", error.message);
  return data ? toCard(data as unknown as Joined) : null;
}

export type TextableFencer = FencerCard & MatchCandidate & { text_mobile: string | null; stop_token: string };

/**
 * Everyone we could match, with their private mobile and their yes. Needs the
 * service-role client. Null means the lookup failed: treat as "can't match",
 * never as "nobody fits".
 */
export async function matchCandidates(admin: SupabaseClient): Promise<TextableFencer[] | null> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [cards, priv, recent, dontContact] = await Promise.all([
    admin.from("confirmed_fencers").select(CONFIRMED_COLUMNS).limit(500),
    admin.from("fencer_private").select("listing_id, text_mobile, text_consent_at, text_stopped_at, stop_token").limit(500),
    admin.from("fencing_job_matches").select("listing_id").gte("created_at", since).limit(5000),
    admin.from("business_outreach").select("business_id").eq("outreach_status", "do_not_contact").limit(5000),
  ]);
  const failed = cards.error ?? priv.error ?? recent.error ?? dontContact.error;
  if (failed) {
    console.error("[fencers] match lookup failed:", failed.message);
    return null;
  }
  const privateById = new Map((priv.data ?? []).map((p) => [p.listing_id as string, p]));
  const jobs = new Map<string, number>();
  for (const r of recent.data ?? []) jobs.set(r.listing_id, (jobs.get(r.listing_id) ?? 0) + 1);

  const leaveAlone = new Set((dontContact.data ?? []).map((o) => o.business_id as string));

  const out: TextableFencer[] = [];
  for (const row of (cards.data ?? []) as unknown as Joined[]) {
    const card = toCard(row);
    const p = privateById.get(row.listing_id);
    const businessId = first(row.listing as { business_id: string | null } | null)?.business_id;
    if (!card || !p || (businessId && leaveAlone.has(businessId))) continue;
    out.push({
      ...card,
      agreed_to_texts: !!p.text_consent_at && !p.text_stopped_at && !!p.text_mobile,
      recent_jobs: jobs.get(row.listing_id) ?? 0,
      text_mobile: p.text_mobile,
      stop_token: p.stop_token,
    });
  }
  return out;
}
