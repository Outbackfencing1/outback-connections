// /j/<token>: a private job link. Two kinds share the address: the farmer's own
// page, and the link inside the text each fencer gets. If the farmer opens the
// link in a text they sent, the cookie on their phone takes them to their page.
// Opening a link changes nothing.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { sydneyDate } from "@/lib/fencers";
import { callDays, checkAnyPost, NOT_SURE, type JobPost } from "@/lib/fencing-job-intake";
import { farmerView, fencerView, jobByFarmerToken, jobUrl, matchByToken, type FarmerView, type FencerView } from "@/lib/fencing-job-server";
import { myJobTokens } from "@/lib/job-cookie";
import { capital, jobWork, placeOf } from "@/lib/job-messages";
import { isPracticeMode, PRACTICE_FARMER, PRACTICE_FENCER, PRACTICE_TAKEN } from "@/lib/practice-mode";
import { practiceFarmerView, practiceFencerView, practiceTakenView } from "@/lib/sample-fencers";
import { createAdminClient } from "@/lib/supabase/admin";
import { isFencingWork } from "@/lib/work-types";
import FarmerJob from "./FarmerJob";
import FencerJob from "./FencerJob";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const find = cache(async (token: string) => {
  const admin = createAdminClient();
  if (!admin) return null;
  const mine = await jobByFarmerToken(admin, token);
  if (mine) return { admin, job: mine, match: null };
  const theirs = await matchByToken(admin, token);
  return theirs && { admin, ...theirs };
});

/** What a messages app shows under the link. Says what it is, not who sent it. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const found = isPracticeMode() ? null : await find(token);
  const title = found ? `${isFencingWork(found.job.work) ? "Fencing job" : "Job"} near ${placeOf(found.job.postcode)}` : "A job — Outback Connections";
  return {
    title,
    description: "A job on Outback Connections.",
    openGraph: { title, description: found ? capital(jobWork(found.job)) : "A job on Outback Connections." },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

async function practice(token: string, query: Record<string, string | string[] | undefined>): Promise<FarmerView | FencerView | null> {
  const checked = checkAnyPost((k) => query[k]);
  const job: JobPost = checked.ok
    ? checked.value
    : { work: "fencing", notes: null, skill: "hinge_joint", postcode: "2800", metres: 800, timing: "within_1_month" };
  if (token === PRACTICE_FENCER) return practiceFencerView(job, token);
  if (token === PRACTICE_TAKEN) return practiceTakenView(job, token);
  if (token !== PRACTICE_FARMER) return null;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const origin = `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const same = new URLSearchParams({ work: job.work, notes: job.notes ?? "", skill: job.skill ?? NOT_SURE, postcode: job.postcode, metres: String(job.metres ?? ""), timing: job.timing });
  return practiceFarmerView(job, token, `${jobUrl(PRACTICE_FENCER, origin)}?${same}`, sydneyDate(), typeof query.for === "string" ? query.for : undefined);
}

export default async function JobLinkPage({ params, searchParams }: Props) {
  const { token } = await params;
  const draft = isPracticeMode();
  let view: FarmerView | FencerView | null = null;
  if (draft) {
    view = await practice(token, await searchParams);
  } else {
    const found = await find(token);
    if (!found) notFound();
    if (found.match && (await myJobTokens()).includes(found.job.farmer_token)) redirect(`/j/${found.job.farmer_token}`);
    view = found.match ? await fencerView(found.admin, found.job, found.match) : await farmerView(found.admin, found.job);
  }
  if (!view) notFound();
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      {draft && (
        <p className="mb-4 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: made-up people, and their numbers ring nobody. Nothing is saved.
        </p>
      )}
      {view.role === "farmer" ? <FarmerJob view={view} /> : <FencerJob view={view} url={draft ? "" : jobUrl(view.token)} days={callDays(sydneyDate())} />}
    </div>
  );
}
