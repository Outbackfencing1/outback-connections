// lib/fencer-photos.ts
// Photos fencers send us. Cleaned of location data, stored, and held until a
// person on our team has looked at them (/dashboard/admin/fencing-jobs).
import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_FENCER_PHOTOS } from "@/lib/fencing-job-intake";
import { stripImageMetadata } from "@/lib/strip-image-metadata";

const BUCKET = "listing-photos";
const MAX_BYTES = 2 * 1024 * 1024;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
/** Photos one fencer can have waiting for us at once. */
const MAX_WAITING = 12;

export function photosFrom(formData: FormData): File[] {
  return formData
    .getAll("photos")
    .filter((f): f is File => typeof f === "object" && f !== null && "size" in f && f.size > 0);
}

export type CleanPhoto = { bytes: Uint8Array; type: string };

/** Checks and cleans every photo before anything is saved. */
export async function cleanPhotos(files: readonly File[]): Promise<{ ok: true; photos: CleanPhoto[] } | { ok: false; error: string }> {
  if (files.length > MAX_FENCER_PHOTOS) return { ok: false, error: `${MAX_FENCER_PHOTOS} photos at a time, please.` };
  const photos: CleanPhoto[] = [];
  for (const file of files) {
    const bytes =
      EXT[file.type] && file.size <= MAX_BYTES
        ? stripImageMetadata(new Uint8Array(await file.arrayBuffer()), file.type)
        : null;
    if (!bytes) return { ok: false, error: "One of those photos couldn't be used. They need to be JPG, PNG or WebP, under 2 MB." };
    photos.push({ bytes, type: file.type });
  }
  return { ok: true, photos };
}

/** Stores them as "waiting". Returns how many were saved, or null if it failed. */
export async function savePhotos(admin: SupabaseClient, listingId: string, photos: readonly CleanPhoto[]): Promise<number | null> {
  if (photos.length === 0) return 0;
  const { count, error: countError } = await admin
    .from("fencer_photos")
    .select("id", { count: "exact", head: true })
    .eq("listing_id", listingId)
    .eq("status", "waiting");
  if (countError) {
    console.error("[fencer-photos] count failed:", countError.message);
    return null;
  }
  const room = MAX_WAITING - (count ?? 0);
  const saved: { listing_id: string; path: string; url: string }[] = [];
  const undo = async () => {
    if (saved.length > 0) await admin.storage.from(BUCKET).remove(saved.map((s) => s.path));
  };
  for (const p of photos.slice(0, Math.max(room, 0))) {
    const path = `fencers/${listingId}/${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${EXT[p.type]}`;
    const { error } = await admin.storage.from(BUCKET).upload(path, Buffer.from(p.bytes), { contentType: p.type, upsert: false });
    if (error) {
      console.error("[fencer-photos] upload failed:", error.message);
      await undo();
      return null;
    }
    saved.push({ listing_id: listingId, path, url: admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
  }
  if (saved.length === 0) return 0;
  const { error } = await admin.from("fencer_photos").insert(saved);
  if (error) {
    console.error("[fencer-photos] not saved:", error.message);
    await undo();
    return null;
  }
  return saved.length;
}

/** We've looked at these: put them on the fencer's page, newest first. */
export async function showPhotos(admin: SupabaseClient, listingId: string): Promise<boolean> {
  const { data: waiting, error } = await admin
    .from("fencer_photos")
    .select("id, url")
    .eq("listing_id", listingId)
    .eq("status", "waiting")
    .order("created_at", { ascending: false });
  if (error) return false;
  if (!waiting?.length) return true;
  const { data: row } = await admin.from("confirmed_fencers").select("photo_urls").eq("listing_id", listingId).maybeSingle();
  if (!row) return false;
  const urls = [...new Set([...waiting.map((w) => w.url as string), ...((row.photo_urls ?? []) as string[])])].slice(0, MAX_FENCER_PHOTOS);
  const { error: showError } = await admin.from("confirmed_fencers").update({ photo_urls: urls }).eq("listing_id", listingId);
  if (showError) {
    console.error("[fencer-photos] not shown:", showError.message);
    return false;
  }
  await admin.from("fencer_photos").update({ status: "shown" }).in("id", waiting.map((w) => w.id));
  return true;
}

/**
 * Someone is deleting their account: their confirmation (skills, number) and
 * every photo they sent go too. A "don't show me" stays. Returns what went
 * wrong, or null.
 */
export async function forgetFencers(admin: SupabaseClient, listingIds: readonly string[]): Promise<string | null> {
  if (listingIds.length === 0) return null;
  const { data: photos, error } = await admin.from("fencer_photos").select("path").in("listing_id", listingIds);
  if (error) return error.message;
  if (photos?.length) {
    // The files sit in a public bucket, so clearing the rows isn't enough.
    const { error: fileError } = await admin.storage.from(BUCKET).remove(photos.map((p) => p.path as string));
    if (fileError) return fileError.message;
    const { error: rowError } = await admin.from("fencer_photos").delete().in("listing_id", listingIds);
    if (rowError) return rowError.message;
  }
  const { error: confirmError } = await admin.from("confirmed_fencers").delete().in("listing_id", listingIds);
  return confirmError?.message ?? null;
}

/** Deletes photos for good: the given one, or everything a fencer sent. */
export async function removePhotos(admin: SupabaseClient, which: { id: string } | { listingId: string }): Promise<void> {
  const query = admin.from("fencer_photos").select("id, listing_id, path, url").neq("status", "removed");
  const { data } = await ("id" in which ? query.eq("id", which.id) : query.eq("listing_id", which.listingId));
  if (!data?.length) return;
  const urls = new Set(data.map((p) => p.url as string));
  const { data: row } = await admin
    .from("confirmed_fencers")
    .select("photo_urls")
    .eq("listing_id", data[0].listing_id)
    .maybeSingle();
  const shown = (row?.photo_urls ?? []) as string[];
  if (shown.some((u) => urls.has(u))) {
    await admin
      .from("confirmed_fencers")
      .update({ photo_urls: shown.filter((u) => !urls.has(u)) })
      .eq("listing_id", data[0].listing_id);
  }
  await admin.from("fencer_photos").update({ status: "removed" }).in("id", data.map((p) => p.id));
  await admin.storage.from(BUCKET).remove(data.map((p) => p.path as string));
}
