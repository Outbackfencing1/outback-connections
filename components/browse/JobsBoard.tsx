// components/browse/JobsBoard.tsx — server component.
// Jobs farmers put up from their own job page: the work, the town, how far and
// when. No names or numbers here.
import Link from "next/link";
import { boardJobs } from "@/lib/job-board";
import { ADD_WORKER_PATH, postWorkHref } from "@/lib/job-form";
import { capital, jobWork, placeOf } from "@/lib/job-messages";
import { timingPhrase } from "@/lib/fencing-job-intake";
import { distanceLabel } from "@/lib/postcode-coords";
import { createAdminClient } from "@/lib/supabase/admin";

const SHOWN = 30;

export default async function JobsBoard({ postcode }: { postcode?: string }) {
  const near = /^\d{4}$/.test(postcode ?? "") ? postcode : undefined;
  const jobs = (await boardJobs(createAdminClient(), { near })).slice(0, SHOWN);
  return (
    <section id="jobs-board" aria-labelledby="jobs-board-title" className="scroll-mt-20">
      <h2 id="jobs-board-title" className="text-xl font-bold text-neutral-900">
        Jobs that need doing{near ? `, closest to ${placeOf(near)} first` : ""}
      </h2>
      {jobs.length === 0 ? (
        <p className="mt-2 text-base text-neutral-700">None up right now.</p>
      ) : (
        <ul className="mt-3 divide-y divide-neutral-200 rounded-2xl border border-neutral-300 bg-white">
          {jobs.map((j) => (
            <li key={j.reference}>
              <Link href={`/jobs/take/${j.reference}`} className="block px-4 py-3 hover:bg-green-50">
                <span className="block text-lg font-bold text-neutral-900">
                  {capital(jobWork(j))}, {placeOf(j.postcode)}
                </span>
                {j.notes && <span className="block text-base text-neutral-800 [overflow-wrap:anywhere]">{j.notes}</span>}
                <span className="block text-base text-neutral-700">
                  {[distanceLabel(j.distance_km), capital(timingPhrase(j.timing))].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 flex flex-wrap gap-x-5 text-base">
        <Link href={ADD_WORKER_PATH} className="flex min-h-11 items-center font-semibold text-green-800 underline">
          Looking for work? Add yourself
        </Link>
        <Link href={postWorkHref()} className="flex min-h-11 items-center font-semibold text-green-800 underline">
          Need something done?
        </Link>
      </p>
    </section>
  );
}
