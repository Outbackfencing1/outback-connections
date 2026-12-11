"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  BOOKING_STAGES,
  RENEWAL_DECISIONS,
  effectiveSponsorPhase,
  findOverlappingBookings,
  hasMaterialCreativeChange,
  sydneyDateIso,
  validateSponsorDraft,
  type BookingStage,
  type RenewalDecision,
  type SponsorCampaign,
  type SponsorDraftInput,
} from "@/lib/sponsorships";

export type SponsorActionResult =
  | { ok: true; message: string; campaignId?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

async function requireRole(level: "staff" | "admin"): Promise<
  | { ok: true; userId: string; isAdmin: boolean }
  | { ok: false; message: string }
> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, message: "Sign in again." };

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  const isAdmin = Boolean(profile?.is_admin);
  const isStaff = isAdmin || Boolean(profile?.is_staff);
  if (level === "admin" && !isAdmin) {
    return { ok: false, message: "Owner/admin approval required for this action." };
  }
  if (!isStaff) {
    return { ok: false, message: "Staff or admins only." };
  }
  return { ok: true, userId: auth.user.id, isAdmin };
}

function dbErrorMessage(err: { code?: string; message?: string } | null): string {
  if (!err) return "Unknown database error.";
  if (err.code === "42P01" || (err.message ?? "").includes("sponsor_campaigns")) {
    return "Sponsorships table is not migrated yet (run 20261122121000_regional_guide_sponsorships.sql when authorised).";
  }
  return err.message ?? "Database error.";
}

async function logSponsorEvent(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  args: {
    campaignId: string;
    actorUserId: string;
    action: string;
    creativeVersion: number;
    detail?: string | null;
  }
) {
  try {
    await admin.from("sponsor_campaign_events").insert({
      campaign_id: args.campaignId,
      actor_user_id: args.actorUserId,
      action: args.action,
      creative_version: args.creativeVersion,
      detail: args.detail ?? null,
    });
  } catch (e) {
    console.error("[sponsorships] event log failed:", e);
  }
}

export async function saveSponsorDraft(
  campaignId: string | null,
  input: SponsorDraftInput
): Promise<SponsorActionResult> {
  const role = await requireRole("staff");
  if (!role.ok) return { ok: false, message: role.message };

  const validated = validateSponsorDraft(input);
  if (!validated.ok) {
    return {
      ok: false,
      message: Object.values(validated.errors)[0] ?? "Check the form fields.",
      fieldErrors: validated.errors,
    };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const v = validated.value;

  if (!campaignId) {
    const { data, error } = await admin
      .from("sponsor_campaigns")
      .insert({
        ...v,
        status: "draft",
        booking_stage: "quote_sent",
        creative_version: 1,
        created_by: role.userId,
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, message: dbErrorMessage(error) };

    await logSponsorEvent(admin, {
      campaignId: data.id as string,
      actorUserId: role.userId,
      action: "draft_created",
      creativeVersion: 1,
      detail: `${v.vendor_name} · ${v.placement_slug} (${v.start_date} to ${v.end_date})`,
    });
    revalidatePath("/dashboard/admin/sponsorships");
    return { ok: true, message: "Draft saved.", campaignId: data.id as string };
  }

  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) {
    return { ok: false, message: "Invalid campaign ID." };
  }

  const { data: prev, error: fetchErr } = await admin
    .from("sponsor_campaigns")
    .select("*")
    .eq("id", campaignId)
    .maybeSingle();
  if (fetchErr) return { ok: false, message: dbErrorMessage(fetchErr) };
  if (!prev) return { ok: false, message: "Campaign not found." };

  const existing = prev as SponsorCampaign;
  const materialChanged = hasMaterialCreativeChange(existing, v);
  const invalidated = materialChanged && existing.status !== "draft";
  const nextVersion = materialChanged ? existing.creative_version + 1 : existing.creative_version;

  const patch: Record<string, unknown> = {
    ...v,
    creative_version: nextVersion,
    updated_at: new Date().toISOString(),
  };
  if (invalidated) {
    patch.status = "draft";
    patch.approved_by = null;
    patch.approved_at = null;
  }

  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update(patch)
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: invalidated ? "creative_edited_invalidated" : "draft_updated",
    creativeVersion: nextVersion,
    detail: invalidated
      ? "Material creative/date/term edit invalidated prior approval; returned to draft."
      : "Draft details updated.",
  });

  revalidatePath("/dashboard/admin/sponsorships");
  revalidatePath("/guides/orange-fencing");
  return {
    ok: true,
    message: invalidated
      ? "Saved. Material changes cleared prior approval and reset campaign to Draft for fresh review."
      : "Draft updated.",
    campaignId,
  };
}

export async function requestSponsorReview(campaignId: string): Promise<SponsorActionResult> {
  const role = await requireRole("staff");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: row, error } = await admin
    .from("sponsor_campaigns")
    .select("*")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) return { ok: false, message: dbErrorMessage(error) };
  if (!row) return { ok: false, message: "Campaign not found." };

  const campaign = row as SponsorCampaign;
  if (campaign.end_date < sydneyDateIso()) {
    return { ok: false, message: "Display period has already ended. Choose current or future dates." };
  }

  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({ status: "in_review", updated_at: new Date().toISOString() })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "requested_review",
    creativeVersion: campaign.creative_version,
  });

  revalidatePath("/dashboard/admin/sponsorships");
  return { ok: true, message: "Submitted for owner review.", campaignId };
}

export async function approveSponsorCampaign(campaignId: string): Promise<SponsorActionResult> {
  const role = await requireRole("admin");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: allRows, error } = await admin.from("sponsor_campaigns").select("*");
  if (error) return { ok: false, message: dbErrorMessage(error) };
  const campaigns = (allRows ?? []) as SponsorCampaign[];
  const target = campaigns.find((c) => c.id === campaignId);
  if (!target) return { ok: false, message: "Campaign not found." };

  const today = sydneyDateIso();
  if (target.end_date < today) {
    return { ok: false, message: "Cannot approve an already-expired campaign period." };
  }

  const overlaps = findOverlappingBookings(target, campaigns, today);
  if (overlaps.length > 0) {
    return {
      ok: false,
      message: `Overlaps existing booking "${overlaps[0].vendor_name}" (${overlaps[0].start_date} – ${overlaps[0].end_date}).`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({
      status: "approved",
      approved_by: role.userId,
      approved_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "approved",
    creativeVersion: target.creative_version,
    detail: `Approved v${target.creative_version} for ${target.start_date} – ${target.end_date}`,
  });

  revalidatePath("/dashboard/admin/sponsorships");
  return { ok: true, message: "Campaign approved. Still hidden until enabled Live (and feature flag on).", campaignId };
}

export async function setSponsorLive(campaignId: string): Promise<SponsorActionResult> {
  const role = await requireRole("admin");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: allRows, error } = await admin.from("sponsor_campaigns").select("*");
  if (error) return { ok: false, message: dbErrorMessage(error) };
  const campaigns = (allRows ?? []) as SponsorCampaign[];
  const target = campaigns.find((c) => c.id === campaignId);
  if (!target) return { ok: false, message: "Campaign not found." };

  const today = sydneyDateIso();
  const phase = effectiveSponsorPhase(target, today);
  if (phase !== "approved" && phase !== "paused") {
    return { ok: false, message: `Campaign must be approved or paused before enabling (current: ${phase}).` };
  }
  if (!target.approved_at || !target.approved_by) {
    return { ok: false, message: "Missing owner approval timestamp." };
  }

  const overlaps = findOverlappingBookings(target, campaigns, today);
  if (overlaps.length > 0) {
    return {
      ok: false,
      message: `Overlaps existing booking "${overlaps[0].vendor_name}" (${overlaps[0].start_date} – ${overlaps[0].end_date}).`,
    };
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({ status: "live", updated_at: nowIso })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "enabled_live",
    creativeVersion: target.creative_version,
  });

  revalidatePath("/dashboard/admin/sponsorships");
  revalidatePath("/guides/orange-fencing");
  return { ok: true, message: "Campaign set to Live for its booked dates.", campaignId };
}

export async function pauseSponsorCampaign(campaignId: string): Promise<SponsorActionResult> {
  const role = await requireRole("admin");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: row, error } = await admin
    .from("sponsor_campaigns")
    .select("creative_version")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) return { ok: false, message: dbErrorMessage(error) };
  if (!row) return { ok: false, message: "Campaign not found." };

  const nowIso = new Date().toISOString();
  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({ status: "paused", paused_at: nowIso, updated_at: nowIso })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "paused",
    creativeVersion: Number(row.creative_version ?? 1),
  });

  revalidatePath("/dashboard/admin/sponsorships");
  revalidatePath("/guides/orange-fencing");
  return { ok: true, message: "Campaign paused.", campaignId };
}

export async function endSponsorCampaign(campaignId: string): Promise<SponsorActionResult> {
  const role = await requireRole("admin");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: row, error } = await admin
    .from("sponsor_campaigns")
    .select("creative_version")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) return { ok: false, message: dbErrorMessage(error) };
  if (!row) return { ok: false, message: "Campaign not found." };

  const nowIso = new Date().toISOString();
  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({ status: "ended", ended_at: nowIso, updated_at: nowIso })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "ended",
    creativeVersion: Number(row.creative_version ?? 1),
  });

  revalidatePath("/dashboard/admin/sponsorships");
  revalidatePath("/guides/orange-fencing");
  return { ok: true, message: "Campaign ended.", campaignId };
}

export async function recordSponsorResults(
  campaignId: string,
  input: {
    booking_stage: string;
    reported_views: string;
    reported_visits: string;
    reported_enquiries: string;
    renewal_decision: string;
    internal_notes: string;
  }
): Promise<SponsorActionResult> {
  const role = await requireRole("staff");
  if (!role.ok) return { ok: false, message: role.message };
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return { ok: false, message: "Invalid campaign ID." };

  const parseCount = (raw: string): number | null | "invalid" => {
    const clean = raw.trim();
    if (!clean) return null;
    if (!/^\d+$/.test(clean)) return "invalid";
    const n = Number(clean);
    return Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000 ? n : "invalid";
  };

  if (!BOOKING_STAGES.includes(input.booking_stage as BookingStage)) {
    return { ok: false, message: "Invalid booking stage." };
  }
  if (!RENEWAL_DECISIONS.includes(input.renewal_decision as RenewalDecision)) {
    return { ok: false, message: "Invalid renewal decision." };
  }

  const views = parseCount(input.reported_views);
  const visits = parseCount(input.reported_visits);
  const enquiries = parseCount(input.reported_enquiries);
  if (views === "invalid" || visits === "invalid" || enquiries === "invalid") {
    return { ok: false, message: "Reported counts must be whole non-negative numbers or blank." };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "Admin database client unavailable." };

  const { data: row, error } = await admin
    .from("sponsor_campaigns")
    .select("creative_version")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) return { ok: false, message: dbErrorMessage(error) };
  if (!row) return { ok: false, message: "Campaign not found." };

  const { error: updErr } = await admin
    .from("sponsor_campaigns")
    .update({
      booking_stage: input.booking_stage,
      reported_views: views,
      reported_visits: visits,
      reported_enquiries: enquiries,
      renewal_decision: input.renewal_decision,
      internal_notes: input.internal_notes.trim().slice(0, 2000) || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", campaignId);
  if (updErr) return { ok: false, message: dbErrorMessage(updErr) };

  await logSponsorEvent(admin, {
    campaignId,
    actorUserId: role.userId,
    action: "ledger_updated",
    creativeVersion: Number(row.creative_version ?? 1),
    detail: `Stage: ${input.booking_stage} · Renewal: ${input.renewal_decision}`,
  });

  revalidatePath("/dashboard/admin/sponsorships");
  return { ok: true, message: "Booking stage & vendor report saved.", campaignId };
}
