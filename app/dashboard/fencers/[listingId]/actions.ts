"use server";

// Ali saves what a fencer said on the phone. Staff only, checked here on every
// call. Private details (mobile for texts, their yes, notes) are written before
// the public row, so a half-finished save never shows someone as confirmed
// without the record behind it.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkConfirm, MAX_FENCER_PHOTOS } from "@/lib/fencer-confirm";
import { isMissingTable } from "@/lib/fencer-store";
import { FENCING_CATEGORY, sydneyDate } from "@/lib/fencers";
import { isPracticeMode } from "@/lib/practice-mode";
import { getStaffAccess } from "@/lib/staff-access";
import { newShortToken } from "@/lib/short-token";
import { stripImageMetadata } from "@/lib/strip-image-metadata";
import { createAdminClient } from "@/lib/supabase/admin";

export type ConfirmState = { errors: Record<string, string>; practice?: boolean };

const BUCKET = "listing-photos";
const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY =
  "This screen needs its database step first (confirmed_fencers.sql). Nothing was saved. Ask Josh.";
/** A fencer we've just spoken to stays listed at least this long. */
const STAY_LISTED_DAYS = 90;

const fail = (message: string): ConfirmState => ({ errors: { _: message } });

async function fencingListing(admin: SupabaseClient, listingId: string) {
  const { data } = await admin
    .from("listings")
    .select("id, slug, title, status, expires_at, business_id, category:categories!inner(slug)")
    .eq("id", listingId)
    .eq("kind", "service_offering")
    .eq("categories.slug", FENCING_CATEGORY)
    .maybeSingle();
  return data;
}

/** The storage path of one of this listing's own photos, or null. */
function ownPath(url: string, listingId: string): string | null {
  const marker = `/${BUCKET}/fencers/${listingId}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const file = url.slice(at + marker.length);
  return /^[a-z0-9-]+\.(jpg|png|webp)$/.test(file) ? `fencers/${listingId}/${file}` : null;
}

export async function confirmFencer(_prev: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const listingId = String(formData.get("listing_id") ?? "");
  const files = formData
    .getAll("photos")
    .filter((f): f is File => typeof f === "object" && f !== null && "size" in f && f.size > 0);
  const keep = formData.getAll("keep_photo").map(String);

  const checked = checkConfirm(
    {
      confirmed_on: formData.get("confirmed_on"),
      skills: formData.getAll("skills"),
      base_postcode: formData.get("base_postcode"),
      travel_km: formData.get("travel_km"),
      work: formData.get("work"),
      booked_until: formData.get("booked_until"),
      show_phone: formData.get("show_phone"),
      public_phone: formData.get("public_phone"),
      text_ok: formData.get("text_ok"),
      text_mobile: formData.get("text_mobile"),
      photos_ok: formData.get("photos_ok"),
      notes: formData.get("notes"),
      photoCount: keep.length + files.length,
    },
    sydneyDate()
  );
  if (isPracticeMode()) {
    return checked.ok ? { errors: {}, practice: true } : { errors: checked.errors };
  }

  const access = await getStaffAccess();
  if (!access.ok) return fail(access.message);
  if (!checked.ok) return { errors: checked.errors };
  if (!UUID.test(listingId)) return fail("That fencer wasn't found.");
  const admin = createAdminClient();
  if (!admin) return fail("Saving isn't set up on this copy of the site.");

  const listing = await fencingListing(admin, listingId);
  if (!listing) return fail("That fencer wasn't found.");
  if (listing.business_id) {
    const { data: outreach } = await admin
      .from("business_outreach")
      .select("outreach_status")
      .eq("business_id", listing.business_id)
      .maybeSingle();
    if (outreach?.outreach_status === "do_not_contact") {
      return fail("This business asked us not to contact them, so they can't be confirmed here.");
    }
  }

  const [{ data: old, error: oldError }, { data: oldPublic, error: oldPublicError }] = await Promise.all([
    admin
      .from("fencer_private")
      .select("text_mobile, text_consent_at, text_consent_by, text_stopped_at, stop_token")
      .eq("listing_id", listingId)
      .maybeSingle(),
    admin.from("confirmed_fencers").select("photo_urls").eq("listing_id", listingId).maybeSingle(),
  ]);
  const readError = oldError ?? oldPublicError;
  if (readError) {
    if (isMissingTable(readError)) return fail(NOT_READY);
    console.error("[confirmFencer] read failed:", readError.message);
    return fail("Couldn't open their record. Nothing was saved. Try again.");
  }

  // Photos: keep the ones still on the form, clean and add the new ones.
  const before = ((oldPublic?.photo_urls ?? []) as string[]).filter(Boolean);
  const kept = before.filter((u) => keep.includes(u));
  const added: { path: string; url: string }[] = [];
  const undoPhotos = async () => {
    if (added.length > 0) await admin.storage.from(BUCKET).remove(added.map((a) => a.path));
  };
  for (const file of files.slice(0, MAX_FENCER_PHOTOS)) {
    const ext = EXT[file.type];
    const clean =
      ext && file.size <= MAX_BYTES
        ? stripImageMetadata(new Uint8Array(await file.arrayBuffer()), file.type)
        : null;
    if (!clean) {
      await undoPhotos();
      return { errors: { photos: `"${file.name}" couldn't be used. Photos need to be JPG, PNG or WebP, under 2 MB.` } };
    }
    const path = `fencers/${listingId}/${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, Buffer.from(clean), { contentType: file.type, upsert: false });
    if (error) {
      console.error("[confirmFencer] photo upload failed:", error.message);
      await undoPhotos();
      return { errors: { photos: "A photo didn't upload. Nothing was saved. Try again." } };
    }
    added.push({ path, url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
  }
  const photo_urls = [...kept, ...added.map((a) => a.url)];

  const v = checked.value;
  const now = new Date();
  // Same number, same standing yes: keep the date they first said it.
  const sameYes =
    !!v.text_mobile && old?.text_mobile === v.text_mobile && !!old.text_consent_at && !old.text_stopped_at;
  const { error: privateError } = await admin.from("fencer_private").upsert({
    listing_id: listingId,
    text_mobile: v.text_mobile,
    text_consent_at: v.text_mobile ? (sameYes ? old!.text_consent_at : now.toISOString()) : null,
    text_consent_by: v.text_mobile ? (sameYes ? old!.text_consent_by : access.userId) : null,
    // A new yes clears an old stop. Without one the stop stays on record.
    text_stopped_at: v.text_mobile ? null : old?.text_stopped_at ?? null,
    stop_token: old?.stop_token ?? newShortToken(),
    confirmed_by: access.userId,
    notes: v.notes,
  });
  if (privateError) {
    await undoPhotos();
    if (isMissingTable(privateError)) return fail(NOT_READY);
    console.error("[confirmFencer] private save failed:", privateError.message);
    return fail("Couldn't save. Try again.");
  }

  const { error: publicError } = await admin.from("confirmed_fencers").upsert({
    listing_id: listingId,
    confirmed_on: v.confirmed_on,
    skills: v.skills,
    base_postcode: v.base_postcode,
    travel_km: v.travel_km,
    taking_work: v.taking_work,
    booked_until: v.booked_until,
    public_phone: v.public_phone,
    photo_urls,
  });
  if (publicError) {
    await undoPhotos();
    console.error("[confirmFencer] public save failed:", publicError.message);
    return fail("Couldn't save. Try again.");
  }

  // Someone we've just spoken to shouldn't drop off the site next week.
  const stayUntil = new Date(now.getTime() + STAY_LISTED_DAYS * 86_400_000);
  if (listing.status === "active" && new Date(listing.expires_at) < stayUntil) {
    const { error } = await admin
      .from("listings")
      .update({ expires_at: stayUntil.toISOString() })
      .eq("id", listingId);
    if (error) console.error("[confirmFencer] expiry not extended:", error.message);
  }

  const gone = before
    .filter((u) => !kept.includes(u))
    .map((u) => ownPath(u, listingId))
    .filter((p): p is string => !!p);
  if (gone.length > 0) await admin.storage.from(BUCKET).remove(gone);

  revalidatePath(`/services/${FENCING_CATEGORY}`);
  revalidatePath(`/services/listing/${listing.slug}`);
  redirect(`/dashboard/fencers?saved=${encodeURIComponent(listing.title)}`);
}

/** Takes them off the confirmed list and deletes the photos, mobile and notes. */
export async function unconfirmFencer(formData: FormData): Promise<void> {
  const listingId = String(formData.get("listing_id") ?? "");
  if (isPracticeMode()) redirect("/dashboard/fencers");
  const access = await getStaffAccess();
  if (!access.ok) redirect("/signin?next=/dashboard/fencers");
  const admin = createAdminClient();
  if (!admin || !UUID.test(listingId)) redirect("/dashboard/fencers");

  const { data: row } = await admin
    .from("confirmed_fencers")
    .select("photo_urls")
    .eq("listing_id", listingId)
    .maybeSingle();
  // Public row first: if the second step fails they're still off the list.
  const { error } = await admin.from("confirmed_fencers").delete().eq("listing_id", listingId);
  if (error) {
    console.error("[unconfirmFencer] failed:", error.message);
    redirect(`/dashboard/fencers/${listingId}?problem=1`);
  }
  const { error: privateError } = await admin.from("fencer_private").delete().eq("listing_id", listingId);
  if (privateError) console.error("[unconfirmFencer] private row left behind:", privateError.message);
  const paths = ((row?.photo_urls ?? []) as string[])
    .map((u) => ownPath(u, listingId))
    .filter((p): p is string => !!p);
  if (paths.length > 0) await admin.storage.from(BUCKET).remove(paths);
  revalidatePath(`/services/${FENCING_CATEGORY}`);
  redirect("/dashboard/fencers?removed=1");
}
