// lib/directory-checks.ts — database side of the directory renewal rules.
// SERVER-ONLY callers: every function takes a service-role client.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  NEVER_RENEW_STATUSES,
  NO_CALL_STATUSES,
  afterRefresh,
  nameKey,
  sourceKey,
} from "@/lib/directory-renewal";

const CHUNK = 100;
const PAGE = 1000;

/**
 * Sources of businesses that must not go back up: they asked not to be
 * contacted, or staff marked them invalid or a duplicate. Null when the list
 * can't be read, in which case the caller must not write anything.
 */
export async function doNotPublishKeys(admin: SupabaseClient): Promise<Set<string> | null> {
  const keys = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("business_outreach")
      .select("business_id, businesses!inner(source_platform, source_external_id)")
      .in("outreach_status", NEVER_RENEW_STATUSES)
      .order("business_id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("[directory checks] do-not-contact read failed:", error.message);
      return null;
    }
    for (const row of data ?? []) {
      for (const b of [row.businesses].flat()) {
        if (b?.source_external_id) keys.add(sourceKey(b.source_platform, b.source_external_id));
      }
    }
    if ((data ?? []).length < PAGE) return keys;
  }
}

const MARK_STRENGTH: Record<string, number> = {
  not_interested: 1,
  invalid_duplicate: 2,
  do_not_contact: 3,
};

/**
 * Every business nobody should ring or renew, by id, with what it was marked.
 * "Do not contact" and "not interested" are about the people, so they also
 * cover the same business found on another site. "Invalid or duplicate" is
 * about one record, so it doesn't. Null when this can't be read, in which case
 * the caller must not show or save anything.
 */
export async function outreachMarks(client: SupabaseClient): Promise<Map<string, string> | null> {
  const marks = new Map<string, string>();
  const byName = new Map<string, string>();
  const postcodes = new Set<string>();
  const strongest = (map: Map<string, string>, key: string | null | undefined, status: string) => {
    if (key && MARK_STRENGTH[status] > (MARK_STRENGTH[map.get(key) ?? ""] ?? 0)) map.set(key, status);
  };
  const failed = (message: string) => {
    console.error("[directory checks] outreach read failed:", message);
    return null;
  };

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("business_outreach")
      .select("business_id, outreach_status, businesses!inner(trading_name, legal_name, postcode, canonical_business_id)")
      .in("outreach_status", NO_CALL_STATUSES)
      .order("business_id")
      .range(from, from + PAGE - 1);
    if (error) return failed(error.message);
    for (const row of data ?? []) {
      const status = row.outreach_status as string;
      strongest(marks, row.business_id as string, status);
      if (status === "invalid_duplicate") continue;
      for (const b of [row.businesses].flat()) {
        strongest(marks, b?.canonical_business_id, status);
        for (const name of [b?.trading_name, b?.legal_name]) {
          const key = nameKey(name, b?.postcode);
          if (!key) continue;
          strongest(byName, key, status);
          postcodes.add(String(b.postcode));
        }
      }
    }
    if ((data ?? []).length < PAGE) break;
  }

  const wanted = Array.from(postcodes);
  for (let i = 0; i < wanted.length; i += CHUNK) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client
        .from("businesses")
        .select("id, trading_name, legal_name, postcode")
        .in("postcode", wanted.slice(i, i + CHUNK))
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) return failed(error.message);
      for (const b of data ?? []) {
        for (const name of [b.trading_name, b.legal_name]) {
          const status = byName.get(nameKey(name, b.postcode) ?? "");
          if (status) strongest(marks, b.id as string, status);
        }
      }
      if ((data ?? []).length < PAGE) break;
    }
  }
  return marks;
}

/**
 * Call after ingest_scraped_business() has refreshed existing entries. The
 * ingest always resets the expiry to its own short period, which would cut
 * back an entry a person has just checked, so this puts the later date back.
 */
export async function keepDirectoryChecks(
  admin: SupabaseClient,
  listingIds: string[]
): Promise<void> {
  const ids = Array.from(new Set(listingIds));
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await admin
      .from("listings")
      .select("id, metadata, expires_at")
      .in("id", ids.slice(i, i + CHUNK))
      .eq("data_source", "scraped")
      .is("user_id", null)
      .not("metadata->>last_check_result", "is", null);
    if (error) {
      console.error("[directory checks] read failed:", error.message);
      continue;
    }
    for (const row of data ?? []) {
      const update = afterRefresh(row.metadata, row.expires_at as string);
      if (!update) continue;
      const { error: updateError } = await admin
        .from("listings")
        .update(update)
        .eq("id", row.id)
        .is("user_id", null);
      if (updateError) {
        console.error("[directory checks] update failed:", row.id, updateError.message);
      }
    }
  }
}
