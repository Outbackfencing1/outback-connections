// components/admin/FencingJobsPanel.tsx — server component, staff only (the
// page checks). What farmers told us two weeks after a match, in five numbers.
import Link from "next/link";
import { dollars, totalJobs } from "@/lib/fencing-job-intake";
import type { JobList } from "@/lib/fencing-job-list";

export default function FencingJobsPanel({ list, linkToAll = true }: { list: JobList; linkToAll?: boolean }) {
  const t = totalJobs(list.rows);
  const cells: [string, string][] = [
    ["Jobs posted", String(t.posted)],
    ["Sent to three fencers", String(t.matched)],
    ["Got done", String(t.done)],
    ["Metres built", t.metres.toLocaleString("en-AU")],
    ["Total cost", dollars(t.cost)],
    ["Cost a metre", t.perMetre === null ? "–" : dollars(t.perMetre, true)],
  ];
  return (
    <section aria-labelledby="fencing-jobs" className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="fencing-jobs" className="text-lg font-bold text-neutral-900">
          Fencing jobs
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
      {t.needsHelp > 0 && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-base font-semibold text-amber-950">
          {t.needsHelp} job{t.needsHelp === 1 ? " needs" : "s need"} us to ring around.
        </p>
      )}
      {(list.state === "ok" || list.state === "practice") && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
            {cells.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-neutral-600">{label}</dt>
                <dd className="text-2xl font-bold tabular-nums text-neutral-900">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-neutral-600">
            {t.asked === 0
              ? "Nobody has been asked how it went yet. We ask two weeks after a match."
              : `${t.answered} of ${t.asked} farmers asked have answered. Metres and cost are what they told us.`}
          </p>
        </>
      )}
    </section>
  );
}
