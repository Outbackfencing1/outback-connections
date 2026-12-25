// components/admin/FencingJobsPanel.tsx — server component, staff only (the
// page checks). Each step from starting a job to a finished fence, counted.
import Link from "next/link";
import { dollars, totalJobs } from "@/lib/fencing-job-intake";
import type { JobList } from "@/lib/fencing-job-list";

export const waitingCount = (list: JobList): number =>
  list.waiting.length + list.photos.length + list.ratings.length + list.rows.flatMap((r) => r.fencers).filter((f) => f.needs_check).length;

export default function FencingJobsPanel({ list, linkToAll = true }: { list: JobList; linkToAll?: boolean }) {
  const t = totalJobs(list.rows);
  const steps: [string, number][] = [
    ["Started a job", list.started],
    ["Posted it", t.posted],
    ["Tapped Text or Call", t.texted],
    ["Got an answer", t.replied],
    ["Job done", t.done],
  ];
  const built: [string, string][] = [
    ["Metres built", t.metres.toLocaleString("en-AU")],
    ["Total cost", dollars(t.cost)],
    ["Cost a metre", t.perMetre === null ? "–" : dollars(t.perMetre, true)],
  ];
  const waiting = waitingCount(list);
  return (
    <section aria-labelledby="fencing-jobs" className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="fencing-jobs" className="text-lg font-bold text-neutral-900">
          Jobs
        </h2>
        {linkToAll && (
          <Link href="/dashboard/admin/fencing-jobs" className="text-sm font-semibold text-green-800 underline">
            See them all
          </Link>
        )}
      </div>
      {list.state === "practice" && (
        <p className="mt-2 inline-block rounded bg-neutral-900 px-2 py-0.5 text-sm font-bold text-white">Sample numbers for the draft</p>
      )}
      {list.state === "not_ready" && (
        <p className="mt-2 text-sm text-neutral-700">Not switched on yet. The database step has to be run first.</p>
      )}
      {list.state === "failed" && <p className="mt-2 text-sm text-red-800">Couldn&apos;t load the jobs just now.</p>}
      {waiting > 0 && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-base font-semibold text-amber-950">
          {waiting === 1 ? "1 thing is" : `${waiting} things are`} waiting for your OK.
        </p>
      )}
      {(list.state === "ok" || list.state === "practice") && (
        <>
          <ol className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200">
            {steps.map(([label, n]) => (
              <li key={label} className="flex items-baseline justify-between gap-4 py-2">
                <span className="text-base text-neutral-800">{label}</span>
                <span className="text-2xl font-bold tabular-nums text-neutral-900">{n.toLocaleString("en-AU")}</span>
              </li>
            ))}
          </ol>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            {built.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-neutral-600">{label}</dt>
                <dd className="text-xl font-bold tabular-nums text-neutral-900">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-neutral-600">
            Started counts visits. We can see the Text button was tapped, not whether the text was sent. Metres and
            cost are what farmers told us.
          </p>
        </>
      )}
    </section>
  );
}
