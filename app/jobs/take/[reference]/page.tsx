// /jobs/take/<reference>: one job off the board. Everyone sees the work, the
// town and when. The farmer's name and number come after "I can do it", and only
// to someone with a page here that we've looked at.
import Link from "next/link";
import { notFound } from "next/navigation";
import { boardJob } from "@/lib/job-board";
import { ADD_WORKER_PATH } from "@/lib/job-form";
import { capital, jobWork, placeOf } from "@/lib/job-messages";
import { timingPhrase } from "@/lib/fencing-job-intake";
import { goLinkClass, quietLinkClass } from "@/lib/link-classes";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentWorker } from "@/lib/worker-link";
import TakeButton from "./TakeButton";

export const metadata = { title: "A job near you — Outback Connections", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function TakeJobPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const admin = createAdminClient();
  const job = await boardJob(admin, reference);
  if (!job) notFound();
  const me = isPracticeMode() ? { trusted: true, live: true, token: "" } : admin && (await currentWorker(admin));
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <p className="text-sm">
        <Link href="/jobs#jobs-board" className="text-neutral-700 underline">
          ← Jobs board
        </Link>
      </p>
      <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
        {capital(jobWork(job))} near {placeOf(job.postcode)}
      </h1>
      <p className="mt-1 text-lg text-neutral-700">{capital(timingPhrase(job.timing))}</p>
      {job.notes && <p className="mt-3 text-lg text-neutral-900 [overflow-wrap:anywhere]">{job.notes}</p>}
      <div className="mt-6">
        {me?.trusted ? (
          <TakeButton reference={job.reference} />
        ) : me ? (
          <p className="rounded-xl border border-neutral-300 bg-white p-4 text-base text-neutral-900">
            We&apos;re still having a look at your page. Once it&apos;s up you can take this job.
          </p>
        ) : (
          <>
            <Link href={ADD_WORKER_PATH} className={goLinkClass}>
              Add yourself to take it
            </Link>
            <p className="mt-2 text-base text-neutral-700">Two minutes, free, no password. It keeps farmers&apos; numbers away from strangers.</p>
            <Link href={`/signin?next=/jobs/take/${job.reference}`} className={`${quietLinkClass} mt-4`}>
              I have an account
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
