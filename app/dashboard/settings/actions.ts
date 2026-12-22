"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lookupAbn } from "@/lib/abr";
import { forgetFencers } from "@/lib/fencer-photos";
import {
  isValidAvailabilityStatus,
  isValidInsuranceBadge,
  isValidRoleTag,
  normaliseAbn,
} from "@/lib/trust";

export type DeleteResult =
  | { ok: true }
  | { ok: false; message: string };

/**
 * Delete the signed-in user's account immediately.
 *
 * - All listings cascade-delete via FK (listings.user_id → auth.users(id)
 *   ON DELETE CASCADE), which cascades again to job_details / freight_details
 *   / service_details / listing_flags.
 * - user_profiles cascades the same way.
 * - We use the admin client because supabase.auth.admin.deleteUser requires
 *   the service role key.
 * - The clean-up runs first and stops on an error. Once the account is gone
 *   nobody can sign in to try again, and anything left would stay public.
 */
export async function deleteAccount(): Promise<DeleteResult> {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, message: "Not signed in." };

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      message: "Account deletion isn't configured on this environment. Contact support.",
    };
  }

  const userId = userData.user.id;
  const stop = (what: string, message: string): DeleteResult => {
    console.error(`[deleteAccount] ${what}:`, userId, message);
    return { ok: false, message: "Couldn't delete the account. Please try again or contact support." };
  };

  const { data: ownedBusinesses, error: ownedError } = await admin
    .from("businesses")
    .select("id")
    .eq("claimed_by", userId);
  if (ownedError) return stop("business read failed", ownedError.message);
  const ownedIds = (ownedBusinesses ?? []).map((b) => b.id as string);

  // Customers' reviews belong to the business and stay. They also name the
  // owner, and the database deletes a review along with the account it names.
  const { error: reviewError } = await admin
    .from("vendor_reviews")
    .update({ target_user_id: null, vendor_reply: null, vendor_replied_at: null })
    .eq("target_user_id", userId)
    .not("target_business_id", "is", null);
  if (reviewError) return stop("reviews not kept", reviewError.message);
  if (ownedIds.length > 0) {
    // Reviews left before the claim name only the business.
    const { error: replyError } = await admin
      .from("vendor_reviews")
      .update({ vendor_reply: null, vendor_replied_at: null })
      .in("target_business_id", ownedIds)
      .not("vendor_reply", "is", null);
    if (replyError) return stop("review replies not cleared", replyError.message);
  }

  const photoError = await removeProfilePhotos(admin, userId);
  if (photoError) return stop("photos not removed", photoError);

  // What they told us as a fencer hangs off the listing, not the account.
  const { data: theirListings, error: listingError } = await admin
    .from("listings")
    .select("id")
    .or([`user_id.eq.${userId}`, ...(ownedIds.length > 0 ? [`business_id.in.(${ownedIds.join(",")})`] : [])].join(","));
  if (listingError) return stop("listing read failed", listingError.message);
  const fencerError = await forgetFencers(admin, (theirListings ?? []).map((l) => l.id as string));
  if (fencerError) return stop("fencer details not removed", fencerError);

  // The business row survives. Take back what the owner added and make it
  // claimable again. The name and district stay. The website goes because the
  // next claim is checked against it. Last, because a retry finds the
  // businesses by their owner.
  if (ownedIds.length > 0) {
    const { error: releaseError } = await admin
      .from("businesses")
      .update({
        claimed_by: null,
        claim_status: "unclaimed",
        claimed_at: null,
        contact_phone: null,
        contact_email: null,
        bio: null,
        photo_urls: [],
        insurances_held: [],
        years_in_district: null,
        availability_status: "available",
        website_url: null,
        services_offered: [],
        role_tags: [],
        abn: null,
        abr_status: null,
        outback_verified: false,
      })
      .in("id", ownedIds)
      .eq("claimed_by", userId);
    if (releaseError) return stop("business release failed", releaseError.message);
  }

  // Deletion record first (the legal-hardening table that was never wired).
  // Written with the service role so it survives the auth user's removal.
  const nowIso = new Date().toISOString();
  const { error: recordError } = await admin.from("account_deletions").insert({
    user_id: userId,
    user_email_snapshot: userData.user.email ?? null,
    deletion_requested_at: nowIso,
    deletion_completed_at: nowIso,
    initiated_by: "user",
    retention_reason: null,
  });
  if (recordError) {
    // Don't block the user's right to delete on our own bookkeeping.
    console.error("[deleteAccount] account_deletions insert failed:", recordError.message);
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return stop("failed", error.message);

  // Sign out the local session (cookie cleanup) and redirect home
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}

/**
 * The photo files sit in a public bucket, so clearing the links isn't enough.
 * Returns what went wrong, or null once the folder is empty.
 */
async function removeProfilePhotos(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  userId: string
): Promise<string | null> {
  const bucket = admin.storage.from("profile-photos");
  for (let page = 0; page < 50; page++) {
    const { data: found, error } = await bucket.list(userId, { limit: 100 });
    if (error) return error.message;
    if (!found?.length) return null;
    const { error: removeError } = await bucket.remove(found.map((f) => `${userId}/${f.name}`));
    if (removeError) return removeError.message;
  }
  return "too many files for one go";
}

export type TrustProfileState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
};

export async function updateTrustProfile(
  _prev: TrustProfileState,
  formData: FormData
): Promise<TrustProfileState> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) {
    return { error: "Please sign in first." };
  }

  const displayName = String(formData.get("display_name") ?? "").trim();
  const tradingName = String(formData.get("trading_name") ?? "").trim();
  const suburb = String(formData.get("suburb") ?? "").trim();
  const postcode = String(formData.get("postcode") ?? "").trim();
  const contactPhone = String(formData.get("contact_phone") ?? "").trim();
  const contactEmail = String(formData.get("contact_email") ?? "").trim();
  const websiteRaw = String(formData.get("website_url") ?? "").trim();
  const servicesRaw = String(formData.get("services_offered") ?? "").trim();
  const bio = String(formData.get("bio") ?? "").trim();
  const abnRaw = String(formData.get("abn") ?? "").trim();
  const yearsRaw = String(formData.get("years_in_district") ?? "").trim();
  const availRaw = String(formData.get("availability_status") ?? "available").trim();
  const availabilityStatus = isValidAvailabilityStatus(availRaw)
    ? availRaw
    : "available";
  const availabilityNote = String(formData.get("availability_note") ?? "").trim();
  const travelArea = String(formData.get("travel_area") ?? "").trim();
  const preferredJobSize = String(formData.get("preferred_job_size") ?? "").trim();
  const insuranceExpiryDate = String(formData.get("insurance_expiry_date") ?? "").trim();
  const rawEquipment = formData
    .getAll("equipment_summary")
    .map((v) => String(v).trim())
    .filter(Boolean);
  const equipmentSummary = Array.from(new Set(rawEquipment)).slice(0, 12);

  let websiteUrl: string | null = null;
  if (websiteRaw) {
    websiteUrl = websiteRaw.startsWith("http")
      ? websiteRaw
      : `https://${websiteRaw}`;
  }

  const servicesOffered = servicesRaw
    ? Array.from(
        new Set(
          servicesRaw
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s.length >= 2 && s.length <= 60)
        )
      ).slice(0, 12)
    : [];

  const rawInsurances = formData.getAll("insurances_held").map((v) => String(v).trim());
  const insurancesHeld = Array.from(new Set(rawInsurances.filter(isValidInsuranceBadge)));

  const rawRoles = formData.getAll("role_tags").map((v) => String(v).trim());
  const roleTags = Array.from(new Set(rawRoles.filter(isValidRoleTag)));

  const fieldErrors: Record<string, string> = {};
  if (displayName.length > 80) {
    fieldErrors.display_name = "Keep your display name under 80 characters.";
  }
  if (tradingName.length > 100) {
    fieldErrors.trading_name = "Keep your property/trading name under 100 characters.";
  }
  if (postcode && !/^\d{4}$/.test(postcode)) {
    fieldErrors.postcode = "Enter a 4-digit Australian postcode.";
  }
  if (bio.length > 600) {
    fieldErrors.bio = "Keep your bio under 600 characters.";
  }

  let yearsInDistrict: number | null = null;
  if (yearsRaw) {
    const n = Number(yearsRaw);
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      fieldErrors.years_in_district = "Enter years between 0 and 100.";
    } else {
      yearsInDistrict = n;
    }
  }

  let cleanAbn: string | null = null;
  let abnVerifiedAt: string | null = null;
  let abnEntityName: string | null = null;
  let abnCheckedNow = false;

  if (abnRaw) {
    cleanAbn = normaliseAbn(abnRaw);
    if (!cleanAbn) {
      fieldErrors.abn = "Enter a valid 11-digit Australian Business Number (ABN).";
    } else {
      const abr = await lookupAbn(cleanAbn);
      if (abr.ok) {
        if (!abr.isActive) {
          fieldErrors.abn = `ABN ${cleanAbn} is not currently active on the Australian Business Register.`;
        } else {
          abnVerifiedAt = new Date().toISOString();
          abnEntityName = abr.entityName;
          abnCheckedNow = true;
        }
      }
    }
  }

  const admin = createAdminClient();
  if (!admin) {
    return { error: "Server configuration error." };
  }

  // The register couldn't be reached: keep an earlier check of the same ABN,
  // but never mark a new one as checked.
  if (cleanAbn && !abnVerifiedAt && !fieldErrors.abn) {
    const { data: previous } = await admin
      .from("user_profiles")
      .select("abn, abn_verified_at, abn_entity_name")
      .eq("user_id", user.id)
      .maybeSingle();
    if (previous?.abn_entity_name && normaliseAbn(previous.abn) === cleanAbn) {
      abnVerifiedAt = previous.abn_verified_at;
      abnEntityName = previous.abn_entity_name;
    }
  }

  // Handle photo gallery (kept photos + new URL + uploaded files)
  const keptPhotos = formData
    .getAll("kept_photo_urls")
    .map((v) => String(v).trim())
    .filter((u) => u.startsWith("http://") || u.startsWith("https://"));

  const newPhotoUrl = String(formData.get("new_photo_url") ?? "").trim();
  const uploadedUrls: string[] = [];

  if (newPhotoUrl) {
    if (newPhotoUrl.startsWith("http://") || newPhotoUrl.startsWith("https://")) {
      uploadedUrls.push(newPhotoUrl);
    } else {
      fieldErrors.photos = "Direct photo URL must start with https://";
    }
  }

  const fileEntries = formData.getAll("photo_files");
  for (const entry of fileEntries) {
    if (typeof entry === "object" && entry !== null && "size" in entry && entry.size > 0) {
      const file = entry as File;
      if (file.size > 5 * 1024 * 1024) {
        fieldErrors.photos = "Each uploaded photo must be 5MB or smaller.";
        break;
      }
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        fieldErrors.photos = "Photos must be JPG, PNG, or WebP images.";
        break;
      }
      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      const storagePath = `${user.id}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const arrayBuf = await file.arrayBuffer();
      const { error: uploadErr } = await admin.storage
        .from("profile-photos")
        .upload(storagePath, Buffer.from(arrayBuf), {
          contentType: file.type,
          upsert: false,
        });
      if (!uploadErr) {
        const { data: pubUrl } = admin.storage
          .from("profile-photos")
          .getPublicUrl(storagePath);
        if (pubUrl?.publicUrl) {
          uploadedUrls.push(pubUrl.publicUrl);
        }
      } else {
        console.error("[updateTrustProfile] photo upload failed:", uploadErr.message);
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  const finalPhotoUrls = Array.from(new Set([...keptPhotos, ...uploadedUrls])).slice(
    0,
    6
  );

  const nowIso = new Date().toISOString();

  const { error: upsertErr } = await admin.from("user_profiles").upsert(
    {
      user_id: user.id,
      display_name: displayName || null,
      trading_name: tradingName || null,
      suburb: suburb || null,
      postcode: postcode || null,
      contact_phone: contactPhone || null,
      contact_email: contactEmail || null,
      website_url: websiteUrl,
      services_offered: servicesOffered,
      photo_urls: finalPhotoUrls,
      bio: bio || null,
      abn: cleanAbn,
      abn_verified_at: abnVerifiedAt,
      abn_entity_name: abnEntityName,
      insurances_held: insurancesHeld,
      role_tags: roleTags,
      years_in_district: yearsInDistrict,
      availability_status: availabilityStatus,
      email_verified_at: user.email_confirmed_at ?? null,
    },
    { onConflict: "user_id" }
  );

  if (upsertErr) {
    return { error: "Could not save your trust profile. Please try again." };
  }

  // Persist optional new contractor & availability freshness columns (graceful if migration pending)
  await admin
    .from("user_profiles")
    .update({
      availability_note: availabilityNote || null,
      availability_updated_at: nowIso,
      travel_area: travelArea || null,
      equipment_summary: equipmentSummary,
      preferred_job_size: preferredJobSize || null,
      insurance_expiry_date: insuranceExpiryDate || null,
    })
    .eq("user_id", user.id);

  // Sync all owner-edited fields to any business claimed by this user
  const bizUpdate: Record<string, unknown> = {
    availability_status: availabilityStatus,
    insurances_held: insurancesHeld,
    role_tags: roleTags,
    photo_urls: finalPhotoUrls,
    last_verified_at: nowIso,
  };
  if (tradingName) bizUpdate.trading_name = tradingName;
  if (suburb) bizUpdate.suburb = suburb;
  if (postcode) bizUpdate.postcode = postcode;
  if (bio) bizUpdate.bio = bio;
  if (contactPhone) bizUpdate.contact_phone = contactPhone;
  if (contactEmail) bizUpdate.contact_email = contactEmail;
  if (websiteUrl) bizUpdate.website_url = websiteUrl;
  if (servicesOffered.length > 0) bizUpdate.services_offered = servicesOffered;
  if (yearsInDistrict !== null) bizUpdate.years_in_district = yearsInDistrict;
  if (cleanAbn) {
    bizUpdate.abn = cleanAbn;
    // "Active" is the register's word, so only its answer just now sets it. When
    // an earlier check was kept, the status stays as it was.
    if (abnCheckedNow) bizUpdate.abr_status = "Active";
    else if (!abnVerifiedAt) bizUpdate.abr_status = null;
    // Keep claim_status = 'claimed' intact so owner confirmation is never overwritten
  }

  const { data: updatedBizRows } = await admin
    .from("businesses")
    .update(bizUpdate)
    .eq("claimed_by", user.id)
    .in("claim_status", ["claimed", "abn_verified", "trusted"])
    .select("id");

  if (updatedBizRows && updatedBizRows.length > 0) {
    await admin
      .from("businesses")
      .update({
        availability_note: availabilityNote || null,
        availability_updated_at: nowIso,
        travel_area: travelArea || null,
        equipment_summary: equipmentSummary,
        preferred_job_size: preferredJobSize || null,
        insurance_expiry_date: insuranceExpiryDate || null,
      })
      .eq("claimed_by", user.id);
  }

  // Also sync phone & email onto the user's active listings (shown to signed-in users there)
  if (contactPhone || contactEmail) {
    const listingContactUpdate: Record<string, unknown> = {};
    if (contactPhone) listingContactUpdate.contact_phone = contactPhone;
    if (contactEmail) listingContactUpdate.contact_email = contactEmail;
    await admin
      .from("listings")
      .update(listingContactUpdate)
      .eq("user_id", user.id)
      .eq("status", "active");
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  revalidatePath("/profiles");
  revalidatePath(`/profile/${user.id}`);
  for (const b of updatedBizRows ?? []) {
    revalidatePath(`/profile/${b.id}`);
  }

  return { ok: true };
}


