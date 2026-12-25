"use server";

import { revalidatePath } from "next/cache";
import { doNotPublishKeys, keepDirectoryChecks } from "@/lib/directory-checks";
import { sourceKey } from "@/lib/directory-renewal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isRuralPostcode } from "@/lib/rural-postcodes";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import type { ListedBusiness } from "@/lib/rural-import";

// ------------------------------------------------------------
// Admin Import Preview / Commit server actions.
// Preview is a DRY RUN (read-only); commit writes via ingest_scraped_business.
// Both are admin-gated app-side, then call the service-role-only RPCs.
// ------------------------------------------------------------

const MAX_BATCH = 500;

async function requireAdmin(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, message: "Sign in." };
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!(profile?.is_admin || profile?.is_staff)) return { ok: false, message: "Staff and admins only." };
  return { ok: true };
}

function parseBatch(
  jsonText: string
): { ok: true; records: Record<string, unknown>[] } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, message: "That isn't valid JSON." };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, message: "Expected a JSON array of import records." };
  }
  if (parsed.length === 0) return { ok: false, message: "The array is empty." };
  if (parsed.length > MAX_BATCH) {
    return { ok: false, message: `Batch too large (${parsed.length}). Keep it under ${MAX_BATCH} per run.` };
  }
  return { ok: true, records: parsed as Record<string, unknown>[] };
}

/**
 * What the rural businesses file is checked against: every business we have,
 * including any marked do-not-contact, and the categories. Read only. Fails
 * rather than return a short list, so a duplicate can't slip through.
 */
export async function whatsListed(): Promise<{ ok: true; categories: [string, string][]; listed: ListedBusiness[] } | { ok: false; message: string }> {
  const gate = await requireAdmin();
  if (!gate.ok) return gate;
  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Import isn't configured on this environment." };
  const [cats, businesses] = await Promise.all([
    admin.from("categories").select("slug, pillar").eq("country_code", "AU").eq("active", true).limit(500),
    fetchAllRows((from, to) => admin.from("businesses").select("trading_name, legal_name, postcode, website_url, abn").order("id").range(from, to)),
  ]);
  if (cats.error || businesses.error) return { ok: false, message: "Couldn't read what's already listed, so nothing was checked. Please try again." };
  return {
    ok: true,
    categories: (cats.data ?? []).map((c) => [c.slug, c.pillar]),
    listed: (businesses.data ?? []).flatMap((b) =>
      [b.trading_name, b.legal_name].filter(Boolean).map((name) => ({ name, postcode: b.postcode ?? "", website: b.website_url, abn: b.abn }))
    ),
  };
}

export type PreviewRow = {
  name: string | null;
  vertical: string | null;
  side: string | null;
  postcode: string | null;
  state: string | null;
  category_input: string | null;
  category_resolved: string | null;
  category_label: string | null;
  business_action: string | null;
  listing_action: string | null;
  existing_listing_slug: string | null;
  valid: boolean;
  errors: string[];
  warnings: string[];
};

export type PreviewSummary = {
  total: number;
  valid: number;
  invalid: number;
  would_create: number;
  would_update: number;
  intra_batch_duplicates: number;
};

export type PreviewResult =
  | { ok: true; summary: PreviewSummary; rows: PreviewRow[] }
  | { ok: false; message: string };

export async function previewImport(jsonText: string): Promise<PreviewResult> {
  const gate = await requireAdmin();
  if (!gate.ok) return { ok: false, message: gate.message };

  const parsed = parseBatch(jsonText);
  if (!parsed.ok) return { ok: false, message: parsed.message };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Import isn't configured on this environment." };

  const { data, error } = await admin.rpc("preview_scraped_import", { p_records: parsed.records });
  if (error) return { ok: false, message: `Preview failed: ${error.message}` };

  return {
    ok: true,
    summary: data.summary as PreviewSummary,
    rows: (data.rows ?? []) as PreviewRow[],
  };
}

export type CommitResult =
  | { ok: true; created: number; updated: number; failed: number; skipped: number; blocked: number; total: number }
  | { ok: false; message: string };

// Writes the batch via ingest_scraped_business (idempotent). Only valid rows are
// sent; the DB function validates again + enforces the trust guards.
export async function commitImport(jsonText: string): Promise<CommitResult> {
  const gate = await requireAdmin();
  if (!gate.ok) return { ok: false, message: gate.message };

  const parsed = parseBatch(jsonText);
  if (!parsed.ok) return { ok: false, message: parsed.message };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Import isn't configured on this environment." };

  const doNotPublish = await doNotPublishKeys(admin);
  if (!doNotPublish) {
    return { ok: false, message: "Couldn't read the do-not-contact list, so nothing was imported. Please try again." };
  }

  let created = 0,
    updated = 0,
    failed = 0,
    skipped = 0,
    blocked = 0;
  const refreshed: string[] = [];

  for (const r of parsed.records) {
    const vertical = r.vertical as string | undefined;
    const postcode = (r.postcode as string | undefined) ?? "";
    const state = (r.state as string | undefined) ?? "NSW";
    if (
      (vertical !== "job" && vertical !== "freight" && vertical !== "service") ||
      !r.source_external_id ||
      !r.source_url ||
      !r.source_platform ||
      !r.name ||
      !isRuralPostcode(postcode, state)
    ) {
      skipped++;
      continue;
    }
    if (doNotPublish.has(sourceKey(r.source_platform, r.source_external_id))) {
      blocked++;
      continue;
    }
    const { data, error } = await admin.rpc("ingest_scraped_business", {
      p_vertical: vertical,
      p_source_platform: r.source_platform,
      p_source_external_id: r.source_external_id,
      p_source_url: r.source_url,
      p_name: r.name,
      p_category_slug: r.category_slug ?? null,
      p_postcode: postcode,
      p_suburb: r.suburb ?? null,
      p_state: r.state ?? null,
      p_website: r.website ?? null,
      p_geo_lat: r.geo_lat ?? null,
      p_geo_lng: r.geo_lng ?? null,
      p_raw_payload: r.raw_payload ?? {},
      p_expiry_days: 45,
    });
    if (error) {
      failed++;
      continue;
    }
    const out = (data ?? {}) as { listing_action?: string; listing_id?: string };
    if (out.listing_action === "preserved_outreach") {
      blocked++;
      continue;
    }
    if (out.listing_action === "created") created++;
    else updated++;
    if (out.listing_id && ["updated", "reclassified"].includes(out.listing_action ?? "")) {
      refreshed.push(out.listing_id);
    }
    // Staff-sourced rows carry source_url_kind (site vs search) so the detail
    // page can word the source link honestly. Scraper rows don't set it.
    const kind = (r.raw_payload as { source_url_kind?: string } | undefined)?.source_url_kind;
    if (out.listing_id && (kind === "site" || kind === "search")) {
      const { data: row } = await admin.from("listings").select("metadata").eq("id", out.listing_id).maybeSingle();
      const meta = row?.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>) : {};
      await admin.from("listings").update({ metadata: { ...meta, source_url_kind: kind } }).eq("id", out.listing_id);
    }
  }

  await keepDirectoryChecks(admin, refreshed);

  revalidatePath("/jobs");
  revalidatePath("/freight");
  revalidatePath("/services");

  return { ok: true, created, updated, failed, skipped, blocked, total: parsed.records.length };
}
