"use server";

// One tap on the calendar: mark some days booked or free, or say it's all still
// right. Also what they do, their photos, and proving their mobile. The link in
// the address is the key.
import { revalidatePath } from "next/cache";
import { sydneyDate } from "@/lib/fencers";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDays, type WorkCalendar } from "@/lib/work-calendar";
import { calendarByToken, setWorkDays } from "@/lib/work-calendar-store";
import { headers } from "next/headers";
import { approveWorker } from "@/lib/approve-worker";
import { parseAuMobile } from "@/lib/au-mobile";
import { cleanPhotos, photosFrom, savePhotos } from "@/lib/fencer-photos";
import { checkDetails } from "@/lib/fencing-job-intake";
import { confirmFencer, FENCER_PAGES } from "@/lib/fencing-job-server";
import { selfDescription } from "@/lib/job-messages";
import { checkCode, sendCode } from "@/lib/phone-check";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { rememberWorker, workerByToken } from "@/lib/worker-link";

export async function saveDays(token: string, days: string[], booked: boolean): Promise<{ ok: true; calendar: WorkCalendar | null } | { ok: false }> {
  const checked = checkDays(days, sydneyDate());
  if (!checked || typeof token !== "string" || typeof booked !== "boolean") return { ok: false };
  if (isPracticeMode()) return { ok: true, calendar: null };
  const admin = createAdminClient();
  const saved = admin && (await setWorkDays(admin, token, checked, booked));
  if (!admin || !saved) return { ok: false };
  const owner = await calendarByToken(admin, token);
  if (owner) revalidatePath(`/services/listing/${owner.slug}`);
  return { ok: true, calendar: saved };
}

export type Saved = { ok: true } | { ok: false; errors: Record<string, string> };
const no = (message: string): Saved => ({ ok: false, errors: { _: message } });
const BAD_LINK = "That link isn't right. Open your own link again.";
const NOT_SAVED = "That didn't save. Try again in a minute.";

/** What they do, how far they go, a line about themselves, and photos. */
export async function saveMyDetails(fd: FormData): Promise<Saved> {
  const checked = checkDetails({ work: fd.getAll("work"), skills: fd.getAll("skills"), travel_km: fd.get("travel_km"), about: fd.get("about") });
  if (!checked.ok) return checked;
  const photos = await cleanPhotos(photosFrom(fd));
  if (!photos.ok) return { ok: false, errors: { photos: photos.error } };
  if (isPracticeMode()) return { ok: true };
  const admin = createAdminClient();
  const me = admin && (await workerByToken(admin, String(fd.get("token") ?? "")));
  if (!admin || !me) return no(BAD_LINK);
  const v = checked.value;
  if (me.waiting) {
    const { error } = await admin.from("fencer_private").update({ waiting: { ...me.waiting, ...v } }).eq("listing_id", me.listing_id);
    if (error) return no(NOT_SAVED);
    await admin.from("listings").update({ description: selfDescription({ ...v, postcode: me.postcode }) }).eq("id", me.listing_id);
  } else if (!me.live || !(await confirmFencer(admin, me.listing_id, { how: "self_added", ...v }))) {
    return no(NOT_SAVED);
  }
  [...FENCER_PAGES(), me.href].forEach((p) => revalidatePath(p));
  await rememberWorker(me.token);
  if ((await savePhotos(admin, me.listing_id, photos.photos)) === null) {
    return { ok: false, errors: { photos: "The rest is saved, but the photos didn't go through. Try them again." } };
  }
  return { ok: true };
}

/** Texts a code to the mobile they gave. Off unless texts are switched on. */
export async function textMeACode(token: string): Promise<Saved> {
  const admin = createAdminClient();
  const me = admin && (await workerByToken(admin, token));
  const mobile = parseAuMobile(me?.waiting?.mobile);
  if (!admin || !me || !mobile) return no(BAD_LINK);
  const sent = await sendCode(admin, me.listing_id, mobile, clientIpFromHeaders(await headers()));
  return sent.ok ? sent : no(sent.error);
}

/** The right code puts them up straight away. Photos still wait for a look. */
export async function enterCode(token: string, code: string): Promise<Saved> {
  const admin = createAdminClient();
  const me = admin && (await workerByToken(admin, token));
  const mobile = parseAuMobile(me?.waiting?.mobile);
  if (!admin || !me?.waiting || !mobile) return no(BAD_LINK);
  const right = await checkCode(admin, me.listing_id, mobile, String(code));
  if (!right.ok) return no(right.error);
  if (!(await approveWorker(admin, me.listing_id, me.waiting, true))) return no(NOT_SAVED);
  [...FENCER_PAGES(), me.href].forEach((p) => revalidatePath(p));
  return { ok: true };
}
