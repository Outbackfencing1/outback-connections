"use server";

// Someone adds themselves: name, what they do, where, how far, mobile and
// photos. No account. Nothing shows until a person on our team has had a look
// (/dashboard/admin/fencing-jobs), because anyone can type anyone's number.
import { headers } from "next/headers";
import { recordAdResult } from "@/lib/ad-results";
import { cleanPhotos, photosFrom, savePhotos } from "@/lib/fencer-photos";
import { listingWithMobile } from "@/lib/fencer-store";
import { skillLabel } from "@/lib/fencers";
import { checkNewFencer } from "@/lib/fencing-job-intake";
import type { WaitingDetails } from "@/lib/fencing-job-list";
import { tellTeam, workTablesReady } from "@/lib/fencing-job-server";
import { placeOf, selfDescription } from "@/lib/job-messages";
import { getLockdownState } from "@/lib/lockdown";
import { buildSlug, getLatestPolicyVersionId } from "@/lib/posting";
import { isPracticeMode, PRACTICE_CALENDAR } from "@/lib/practice-mode";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { newShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { calendarToken } from "@/lib/work-calendar-store";
import { FENCING_WORK, isFencingWork, workLabel, workType } from "@/lib/work-types";
import { rememberWorker } from "@/lib/worker-link";

export type AddResult = { ok: true; href: string } | { ok: false; errors: Record<string, string> };

const HELP = "help@outbackconnections.com.au";
const TROUBLE = `Something went wrong at our end. Try again, or email ${HELP}.`;
const PER_DAY = 3;
const no = (message: string): AddResult => ({ ok: false, errors: { _: message } });

const willingness = (km: number): string => (km <= 50 ? "within_50km" : km <= 200 ? "within_200km" : "state_wide");

export async function addWorker(formData: FormData): Promise<AddResult> {
  const checked = checkNewFencer({
    name: formData.get("name"),
    work: formData.getAll("work"),
    skills: formData.getAll("skills"),
    about: formData.get("about"),
    postcode: formData.get("postcode"),
    travel_km: formData.get("travel_km"),
    mobile: formData.get("mobile"),
    consent: formData.get("consent"),
    website: formData.get("website"),
  });
  const photos = await cleanPhotos(photosFrom(formData));
  if (!checked.ok || !photos.ok) {
    return { ok: false, errors: { ...(checked.ok ? {} : checked.errors), ...(photos.ok ? {} : { photos: photos.error }) } };
  }
  // Bots fill the hidden field. Pretend it worked; write nothing.
  if (isPracticeMode()) return { ok: true, href: `/c/${PRACTICE_CALENDAR}?new=1` };
  if (checked.honeypot) return { ok: true, href: "/" };
  const v = checked.value;
  if ((await getLockdownState()).active) return no("New listings are paused for now. Try again later.");
  const admin = createAdminClient();
  if (!admin || !(await workTablesReady())) return no(TROUBLE);

  const h = await headers();
  const ip = clientIpFromHeaders(h);
  if (ip) {
    const { count } = await admin
      .from("fencer_private")
      .select("listing_id", { count: "exact", head: true })
      .eq("added_ip", ip)
      .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    if ((count ?? 0) >= PER_DAY) return no(`That's a few from here today. Email ${HELP} and we'll add the rest.`);
  }

  // Filed under their main work. Everything they ticked still finds them.
  const home = workType(v.work.includes(FENCING_WORK) ? FENCING_WORK : v.work[0]).categories[0];
  const [{ data: category }, policy, same_as] = await Promise.all([
    admin.from("categories").select("id").eq("slug", home).maybeSingle(),
    getLatestPolicyVersionId(),
    listingWithMobile(admin, v.postcode, v.mobile, v.work),
  ]);
  if (!category || !policy) return no(TROUBLE);

  const { data: listing, error } = await admin
    .from("listings")
    .insert({
      kind: "service_offering",
      vertical: "service",
      side: "supply",
      data_source: "manual",
      status: "pending_review",
      category_id: category.id,
      title: v.name,
      description: selfDescription(v),
      postcode: v.postcode,
      contact_phone: v.mobile.display,
      policy_version_id: policy,
      slug: `pending-${v.postcode}-${newShortToken()}`,
    })
    .select("id, anonymised_id")
    .single();
  if (error || !listing) {
    console.error("[add-worker] listing not saved:", error?.message);
    return no(TROUBLE);
  }
  const waiting: WaitingDetails = { work: v.work, about: v.about, skills: v.skills, travel_km: v.travel_km, mobile: v.mobile.display, same_as };
  const steps = [
    await admin.from("listings").update({ slug: buildSlug(v.name, v.postcode, listing.anonymised_id) }).eq("id", listing.id),
    await admin
      .from("service_details")
      .insert({ listing_id: listing.id, direction: "offering", travel_willingness: willingness(v.travel_km) }),
    await admin.from("fencer_private").insert({
      listing_id: listing.id,
      waiting,
      added_ip: ip,
      user_agent: h.get("user-agent")?.slice(0, 400) ?? null,
    }),
  ];
  const failed = steps.find((s) => s.error)?.error;
  if (failed) {
    console.error("[add-worker] not finished:", failed.message);
    await admin.from("listings").delete().eq("id", listing.id);
    return no(TROUBLE);
  }
  await recordAdResult("worker");
  const saved = await savePhotos(admin, listing.id, photos.photos);
  await tellTeam(
    `New person to check: ${v.name}, ${placeOf(v.postcode)}`,
    [
      `${v.name} added themselves.`,
      `Does: ${[...v.work.filter((w) => !isFencingWork(w)).map(workLabel), ...v.skills.map(skillLabel)].join(", ")}`,
      ...(v.about ? [`In their words: ${v.about}`] : []),
      `Works from: ${placeOf(v.postcode)}, up to ${v.travel_km} km`,
      `Photos: ${saved ?? "didn't save, ask them to send again"}`,
      ...(same_as ? ["Their mobile is already on a listing. Saying OK updates that one instead of adding a second."] : []),
    ],
    "New person"
  );
  const token = await calendarToken(admin, listing.id);
  if (!token) return { ok: true, href: "/" };
  await rememberWorker(token);
  return { ok: true, href: `/c/${token}?new=1` };
}
