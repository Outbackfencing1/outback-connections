// lib/fencing-job-match.ts
// What happens once a farmer's mobile is proven: pick three confirmed fencers
// who agreed to texts and tell them, or, if fewer than three fit, tell nobody
// and alert our team. The farmer is told which of those happened.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAuMobile } from "@/lib/au-mobile";
import { buildHtmlFooter, buildTextFooter, escapeHtml, NOTIFICATION_TO, sendEmail } from "@/lib/email";
import { matchCandidates } from "@/lib/fencer-store";
import { MATCHES_WANTED, pickFencers, skillLabel, sydneyDate } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";
import { sendText } from "@/lib/sms";
import { jobToFencerText, type SmsStatus } from "@/lib/sms-policy";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";

export type JobForMatch = {
  id: string;
  reference: string;
  skill: string | null;
  details: string | null;
  postcode: string;
  mobile: string;
};

export type JobResult = {
  reference: string;
  /** "told": three fencers were texted. "we_ring": our team takes it from here. */
  outcome: "told" | "we_ring";
  fencers: { title: string; distance_km: number | null }[];
};

export async function matchJob(admin: SupabaseClient, job: JobForMatch): Promise<JobResult> {
  const candidates = await matchCandidates(admin);
  const pick = candidates
    ? pickFencers({ skill: job.skill, postcode: job.postcode }, candidates, sydneyDate())
    : { enough: false, chosen: [], fits: 0 };

  if (!pick.enough) {
    await setStatus(admin, job.id, { status: "needs_help" });
    const why = candidates
      ? `Only ${pick.fits} confirmed fencer${pick.fits === 1 ? "" : "s"} fit this job, and we need ${MATCHES_WANTED}. Nobody was texted.`
      : "We couldn't check the fencer list, so nobody was texted.";
    await alertTeam(admin, job, why);
    return { reference: job.reference, outcome: "we_ring", fencers: [] };
  }

  const { error: matchError } = await admin.from("fencing_job_matches").insert(
    pick.chosen.map((m, i) => ({
      job_id: job.id,
      listing_id: m.fencer.listing_id,
      rank: i + 1,
      distance_km: m.distance_km,
    }))
  );
  if (matchError) {
    console.error("[fencing-job] match not saved:", matchError.message);
    await setStatus(admin, job.id, { status: "needs_help" });
    await alertTeam(admin, job, "The match couldn't be saved, so nobody was texted.");
    return { reference: job.reference, outcome: "we_ring", fencers: [] };
  }
  await setStatus(admin, job.id, { status: "matched", matched_at: new Date().toISOString() });

  const results: { title: string; distance_km: number; status: SmsStatus }[] = [];
  for (const m of pick.chosen) {
    const status = await sendText(admin, {
      kind: "job_to_fencer",
      to: m.fencer.text_mobile!,
      body: jobToFencerText({
        skill: job.skill,
        details: job.details,
        postcode: job.postcode,
        distanceKm: m.distance_km,
        farmerMobile: job.mobile,
        reference: job.reference,
        stopUrl: `${BASE_URL}/s/${m.fencer.stop_token}`,
      }),
      jobId: job.id,
      listingId: m.fencer.listing_id,
    });
    await admin
      .from("fencing_job_matches")
      .update({ text_status: status })
      .eq("job_id", job.id)
      .eq("listing_id", m.fencer.listing_id);
    results.push({ title: m.fencer.title, distance_km: m.distance_km, status });
  }

  const missed = results.filter((r) => r.status !== "sent");
  const fencers = results.map(({ title, distance_km }) => ({ title, distance_km }));
  if (missed.length > 0) {
    await alertTeam(
      admin,
      job,
      `Three fencers fit, but these didn't get the text, so ring them: ${missed.map((m) => `${m.title} (${m.status})`).join(", ")}.`
    );
    return { reference: job.reference, outcome: "we_ring", fencers };
  }
  return { reference: job.reference, outcome: "told", fencers };
}

/** For a retry after a dropped connection: what already happened to this job. */
export async function pastResult(admin: SupabaseClient, jobId: string): Promise<JobResult | null> {
  const { data: job } = await admin.from("fencing_jobs").select("reference, status").eq("id", jobId).maybeSingle();
  if (!job || job.status === "awaiting_code") return null;
  const { data: matches } = await admin
    .from("fencing_job_matches")
    .select("distance_km, text_status, rank, listing:listings(title)")
    .eq("job_id", jobId)
    .order("rank");
  const rows = matches ?? [];
  return {
    reference: job.reference,
    outcome: rows.length === MATCHES_WANTED && rows.every((m) => m.text_status === "sent") ? "told" : "we_ring",
    fencers: rows.map((m) => ({
      title: ((Array.isArray(m.listing) ? m.listing[0] : m.listing) as { title: string } | null)?.title ?? "A fencer",
      distance_km: m.distance_km,
    })),
  };
}

async function setStatus(admin: SupabaseClient, id: string, values: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("fencing_jobs").update(values).eq("id", id);
  if (error) console.error("[fencing-job] status not saved:", error.message);
}

/** Emails our team so a person rings around. The job also shows on the dashboard. */
export async function alertTeam(admin: SupabaseClient, job: JobForMatch, why: string): Promise<void> {
  const mobile = parseAuMobile(job.mobile)?.display ?? job.mobile;
  const place = [townFor(job.postcode), job.postcode].filter(Boolean).join(" ");
  const body = [
    `A farmer needs a fencer and we have to ring around.`,
    ``,
    why,
    ``,
    `Job: ${job.reference}`,
    `Needs: ${job.skill ? skillLabel(job.skill) : "Not sure yet"}`,
    `Where: ${place}`,
    `Farmer's mobile: ${mobile}`,
    ...(job.details ? [`They said: ${job.details}`] : []),
    ``,
    `The farmer was told we'd ring them. All jobs: ${BASE_URL}/dashboard/admin/fencing-jobs`,
  ].join("\n");
  const footer = {
    reference: job.reference,
    whyAreYouGettingThis: "You run Outback Connections and a fencing job needs a person to ring around.",
  };
  try {
    const res = await sendEmail({
      to: NOTIFICATION_TO,
      subject: `Ring around: fencing job near ${place} (${job.reference})`,
      text: body + buildTextFooter(footer),
      html: `<div style="font-family:-apple-system,system-ui,sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#111;line-height:1.5;"><pre style="white-space:pre-wrap;font:inherit;">${escapeHtml(body)}</pre>${buildHtmlFooter(footer)}</div>`,
    });
    if (res.ok) await setStatus(admin, job.id, { alert_sent_at: new Date().toISOString() });
    else console.error("[fencing-job] alert not sent:", res.reason);
  } catch (e) {
    console.error("[fencing-job] alert not sent:", e instanceof Error ? e.message : e);
  }
}
