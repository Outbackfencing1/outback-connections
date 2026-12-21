// /j/<token> — the link in the two-week text: did the job get done, how many
// metres, what did it cost. Opening the link changes nothing.
import { notFound } from "next/navigation";
import { skillLabel } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";
import { isPracticeMode, PRACTICE_TOKEN } from "@/lib/practice-mode";
import { isShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";
import OutcomeForm from "./OutcomeForm";

export const metadata = {
  title: "Did your fencing job get done? — Outback Connections",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export const dynamic = "force-dynamic";

type Job = {
  skill: string | null;
  postcode: string;
  followup_sent_at: string | null;
  outcome: string | null;
  outcome_metres: number | null;
  outcome_cost: number | string | null;
};

async function load(token: string): Promise<Job | null> {
  if (isPracticeMode() && token === PRACTICE_TOKEN) {
    return { skill: "hinge_joint", postcode: "2800", followup_sent_at: "2026-12-15", outcome: null, outcome_metres: null, outcome_cost: null };
  }
  const admin = isShortToken(token) ? createAdminClient() : null;
  if (!admin) return null;
  const { data } = await admin
    .from("fencing_jobs")
    .select("skill, postcode, followup_sent_at, outcome, outcome_metres, outcome_cost")
    .eq("followup_token", token)
    .maybeSingle();
  // The link only exists for the farmer once we've sent it.
  return data?.followup_sent_at ? data : null;
}

export default async function OutcomePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const job = await load(token);
  if (!job) notFound();
  const place = [townFor(job.postcode), job.postcode].filter(Boolean).join(" ");
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Did your fencing job get done?</h1>
      <p className="mt-1 text-lg text-neutral-700">
        {job.skill ? skillLabel(job.skill) : "Fencing"} near {place}
      </p>
      <OutcomeForm
        token={token}
        before={{
          outcome: job.outcome,
          metres: job.outcome_metres,
          cost: job.outcome_cost === null ? null : Number(job.outcome_cost),
        }}
      />
    </div>
  );
}
