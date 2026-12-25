"use server";

// Everything that can be done from a private job link. The link is the only
// key, so each action looks the job up again and only changes that job, or the
// one fencer the link belongs to. Opening a link changes nothing.
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanPhotos, photosFrom, savePhotos } from "@/lib/fencer-photos";
import { sydneyDate } from "@/lib/fencers";
import { checkBoard, checkDetails, checkMaterials, checkOutcome, checkRating, checkReply, type JobReply } from "@/lib/fencing-job-intake";
import {
  canAnswer,
  confirmFencer,
  countJobs,
  FENCER_PAGES,
  jobByFarmerToken,
  matchByToken,
  pickedMobile,
  sendToDaryl,
  tellTeam,
  type JobRecord,
  type MatchRecord,
} from "@/lib/fencing-job-server";
import { myJobTokens } from "@/lib/job-cookie";
import { saveRating } from "@/lib/job-ratings";
import { placeOf, replyLine } from "@/lib/job-messages";
import { DARYL_SALES_PHONE } from "@/lib/outback-products";
import { isPracticeMode } from "@/lib/practice-mode";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { createAdminClient } from "@/lib/supabase/admin";
import { calendarToken } from "@/lib/work-calendar-store";
import { rememberWorker } from "@/lib/worker-link";

type Errors = Record<string, string>;
export type Saved = { ok: true } | { ok: false; errors: Errors };
export type ReplySaved = { ok: true; reply: JobReply; needs_check: boolean } | { ok: false; errors: Errors };

const no = (message: string): { ok: false; errors: Errors } => ({ ok: false, errors: { _: message } });
const BAD_LINK = "That link isn't right. Open it from the text again.";
const NOT_SAVED = "That didn't save. Try again in a minute.";
const CLOSED = "This job isn't open any more.";
const text = (fd: FormData, name: string): string => String(fd.get(name) ?? "");

async function fencerLink(fd: FormData): Promise<{ admin: SupabaseClient; job: JobRecord; match: MatchRecord } | null> {
  const admin = createAdminClient();
  const found = admin && (await matchByToken(admin, text(fd, "token")));
  return admin && found ? { admin, ...found } : null;
}

// ------------------------------------------------------------------- the fencer

/** "I can do it", with a price or a time to ring. This confirms their page. */
export async function answerJob(fd: FormData): Promise<ReplySaved> {
  const checked = checkReply(
    { kind: fd.get("kind"), price: fd.get("price"), per: fd.get("per"), call_on: fd.get("call_on"), call_part: fd.get("call_part") },
    sydneyDate()
  );
  if (!checked.ok) return checked;
  const r = checked.value;
  if (isPracticeMode()) return { ok: true, reply: r, needs_check: false };
  const link = await fencerLink(fd);
  if (!link) return no(BAD_LINK);
  const { admin, job, match } = link;
  if (!canAnswer(job)) return no(CLOSED);

  // Someone answering their own job would confirm themselves. Same phone or
  // same connection: keep the answer, but a person looks before it counts.
  const ip = clientIpFromHeaders(await headers());
  const sameHands = (await myJobTokens()).includes(job.farmer_token) || (!!ip && ip === job.poster_ip);
  const needs_check = match.replied_at ? match.needs_check : sameHands;

  const { error } = await admin
    .from("fencing_job_matches")
    .update({
      replied_at: match.replied_at ?? new Date().toISOString(),
      reply_kind: r.kind,
      reply_price: r.kind === "price" ? r.price : null,
      reply_per: r.kind === "price" ? r.per : null,
      reply_call_on: r.kind === "call" ? r.on : null,
      reply_call_part: r.kind === "call" ? r.part : null,
      needs_check,
    })
    .eq("token", match.token);
  if (error) {
    console.error("[job-link] answer not saved:", error.message);
    return no(NOT_SAVED);
  }
  if (!needs_check) {
    await confirmFencer(admin, match.listing_id, { how: "job_reply", also: job.skill, also_work: job.work });
    // Their own link, remembered on this phone, so the jobs board knows them.
    const own = await calendarToken(admin, match.listing_id);
    if (own) await rememberWorker(own);
    FENCER_PAGES().forEach((p) => revalidatePath(p));
  } else if (!match.replied_at) {
    await tellTeam(
      `Check this answer: job near ${placeOf(job.postcode)} (${job.reference})`,
      [
        "A fencer answered a job from the same phone or internet connection that posted it.",
        "It might be fine (same house, same tower), or someone confirming themselves.",
        "",
        `Their answer: ${replyLine(r)}`,
      ],
      job.reference
    );
  }
  return { ok: true, reply: r, needs_check };
}

/** What else they do, how far they go, their number and photos. All optional. */
export async function saveDetails(fd: FormData): Promise<Saved> {
  const checked = checkDetails({ work: fd.getAll("work"), skills: fd.getAll("skills"), travel_km: fd.get("travel_km"), about: fd.get("about") });
  if (!checked.ok) return checked;
  const photos = await cleanPhotos(photosFrom(fd));
  if (!photos.ok) return { ok: false, errors: { photos: photos.error } };
  if (isPracticeMode()) return { ok: true };
  const link = await fencerLink(fd);
  if (!link) return no(BAD_LINK);
  const { admin, match } = link;
  if (!match.replied_at || match.needs_check) return no("Answer the job first.");
  const show = text(fd, "show_phone") === "yes";
  const ok = await confirmFencer(admin, match.listing_id, {
    how: "job_reply",
    ...checked.value,
    public_phone: show ? await pickedMobile(admin, match.listing_id) : null,
  });
  if (!ok) return no(NOT_SAVED);
  FENCER_PAGES().forEach((p) => revalidatePath(p));
  if ((await savePhotos(admin, match.listing_id, photos.photos)) === null) {
    return { ok: false, errors: { photos: "The rest is saved, but the photos didn't go through. Try them again." } };
  }
  return { ok: true };
}

/** The fencer says it's built, with photos if they have any. */
export async function finishJob(fd: FormData): Promise<Saved> {
  const photos = await cleanPhotos(photosFrom(fd));
  if (!photos.ok) return { ok: false, errors: { photos: photos.error } };
  if (isPracticeMode()) return { ok: true };
  const link = await fencerLink(fd);
  if (!link) return no(BAD_LINK);
  const { admin, match } = link;
  if (!match.replied_at) return no("Answer the job first.");
  const { error } = await admin
    .from("fencing_job_matches")
    .update({ done_at: match.done_at ?? new Date().toISOString() })
    .eq("token", match.token);
  if (error) {
    console.error("[job-link] finish not saved:", error.message);
    return no(NOT_SAVED);
  }
  if (!match.needs_check) await confirmFencer(admin, match.listing_id, { how: "job_reply" });
  if ((await savePhotos(admin, match.listing_id, photos.photos)) === null) {
    return { ok: false, errors: { photos: "That's marked as done, but the photos didn't go through. Try them again." } };
  }
  return { ok: true };
}

/** "Don't show me to farmers", and changing their mind. */
export async function setStopped(fd: FormData): Promise<Saved> {
  if (isPracticeMode()) return { ok: true };
  const link = await fencerLink(fd);
  if (!link) return no(BAD_LINK);
  const { error } = await link.admin
    .from("fencer_private")
    .upsert({ listing_id: link.match.listing_id, stopped_at: text(fd, "stop") === "yes" ? new Date().toISOString() : null });
  if (error) {
    console.error("[job-link] stop not saved:", error.message);
    return no(NOT_SAVED);
  }
  return { ok: true };
}

// ------------------------------------------------------------------- the farmer

/** Did it get done, who by, what did it cost, and how were they. */
export async function saveOutcome(fd: FormData): Promise<Saved> {
  const checked = checkOutcome({ outcome: fd.get("outcome"), who: fd.get("who"), metres: fd.get("metres"), cost: fd.get("cost") });
  if (!checked.ok) return checked;
  const rated = checkRating({ stars: fd.get("stars"), words: fd.get("words") });
  if (!rated.ok) return rated;
  if (isPracticeMode()) return { ok: true };
  const v = checked.value;
  const admin = createAdminClient();
  const job = admin && (await jobByFarmerToken(admin, text(fd, "token")));
  if (!admin || !job) return no(BAD_LINK);
  let by: string | null = null;
  if (v.rank !== null) {
    const { data } = await admin.from("fencing_job_matches").select("listing_id").eq("job_id", job.id).eq("rank", v.rank).maybeSingle();
    if (!data) return { ok: false, errors: { who: "Pick who did it." } };
    by = data.listing_id;
  }
  const { error } = await admin
    .from("fencing_jobs")
    .update({ outcome: v.outcome, outcome_listing_id: by, outcome_metres: v.metres, outcome_cost: v.cost, outcome_at: new Date().toISOString() })
    .eq("id", job.id);
  if (error) {
    console.error("[job-link] outcome not saved:", error.message);
    return no(NOT_SAVED);
  }
  if (await saveRating(admin, job, by, rated.value)) {
    await tellTeam(`A rating to look at: job near ${placeOf(job.postcode)} (${job.reference})`, ["A farmer has rated someone who did their job. It isn't public until you say OK."], job.reference);
  }
  for (const id of new Set([by, job.outcome_listing_id])) if (id) await countJobs(admin, id);
  FENCER_PAGES().forEach((p) => revalidatePath(p));
  return { ok: true };
}

/** Up on the jobs board, with a name and a mobile for people who can do it. */
export async function putOnBoard(fd: FormData): Promise<Saved> {
  const checked = checkBoard({ name: fd.get("name"), mobile: fd.get("mobile"), consent: fd.get("consent") });
  if (!checked.ok) return checked;
  if (isPracticeMode()) return { ok: true };
  const admin = createAdminClient();
  const job = admin && (await jobByFarmerToken(admin, text(fd, "token")));
  if (!admin || !job) return no(BAD_LINK);
  if (!canAnswer(job)) return no(CLOSED);
  const { error } = await admin
    .from("fencing_jobs")
    .update({ board_name: checked.value.name, board_mobile: checked.value.mobile.e164, board_at: new Date().toISOString() })
    .eq("id", job.id);
  if (error) {
    console.error("[board] not put up:", error.message);
    return no(NOT_SAVED);
  }
  revalidatePath("/jobs");
  return { ok: true };
}

/** Off the board again. The name and number go with it. */
export async function takeOffBoard(fd: FormData): Promise<Saved> {
  if (isPracticeMode()) return { ok: true };
  const admin = createAdminClient();
  const job = admin && (await jobByFarmerToken(admin, text(fd, "token")));
  if (!admin || !job) return no(BAD_LINK);
  const { error } = await admin.from("fencing_jobs").update({ board_name: null, board_mobile: null, board_at: null }).eq("id", job.id);
  if (error) {
    console.error("[board] not taken down:", error.message);
    return no(NOT_SAVED);
  }
  revalidatePath("/jobs");
  return { ok: true };
}

/** "Get the mesh and pickets priced." Once a job, straight to Daryl. */
export async function askForPrice(fd: FormData): Promise<Saved> {
  const checked = checkMaterials({ name: fd.get("name"), mobile: fd.get("mobile"), metres: fd.get("metres"), consent: fd.get("consent") });
  if (!checked.ok) return checked;
  if (isPracticeMode()) return { ok: true };
  const v = checked.value;
  const admin = createAdminClient();
  const job = admin && (await jobByFarmerToken(admin, text(fd, "token")));
  if (!admin || !job) return no(BAD_LINK);
  const { data: claimed, error } = await admin
    .from("fencing_jobs")
    .update({ materials_name: v.name, materials_mobile: v.mobile.e164, materials_metres: v.metres, materials_asked_at: new Date().toISOString() })
    .eq("id", job.id)
    .is("materials_asked_at", null)
    .select("id");
  if (error) {
    console.error("[materials] not saved:", error.message);
    return no(NOT_SAVED);
  }
  // A second tap: Daryl already has it.
  if (!claimed?.length) return { ok: true };
  if (await sendToDaryl(job, v)) {
    await admin.from("fencing_jobs").update({ materials_sent_at: new Date().toISOString() }).eq("id", job.id);
    return { ok: true };
  }
  await admin.from("fencing_jobs").update({ materials_asked_at: null }).eq("id", job.id);
  return no(`That didn't reach Daryl. Ring ${DARYL_SALES_PHONE} instead.`);
}
