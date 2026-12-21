// /dashboard/admin/fencing-jobs — staff and admins. Every job posted with a
// mobile, the ones waiting on us first. Personal details: never public.
import Link from "next/link";
import { redirect } from "next/navigation";
import FencingJobsPanel from "@/components/admin/FencingJobsPanel";
import { parseAuMobile } from "@/lib/au-mobile";
import { plainDate, skillLabel, sydneyDate } from "@/lib/fencers";
import { dollars } from "@/lib/fencing-job-intake";
import { fencingJobs } from "@/lib/fencing-job-list";
import { townFor } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import type { JobListRow } from "@/lib/sample-fencers";
import { getStaffAccess } from "@/lib/staff-access";
import { NotAllowed } from "@/app/dashboard/fencers/StaffGate";
import { markSorted } from "./actions";

export const metadata = { title: "Fencing jobs — Outback Connections", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const waiting = (j: JobListRow) => j.status === "needs_help" || j.status === "verified";

function whatHappened(j: JobListRow): string {
  if (waiting(j)) return "Fewer than three fencers fit, or a text didn't go. Ring around.";
  if (j.outcome === "done") {
    const bits = [
      j.outcome_metres ? `${j.outcome_metres.toLocaleString("en-AU")} m` : null,
      j.outcome_cost ? dollars(Number(j.outcome_cost)) : null,
    ].filter(Boolean);
    return bits.length ? `Done: ${bits.join(", ")}` : "Done. No numbers given.";
  }
  if (j.outcome === "not_yet") return "Not done yet, the farmer says.";
  if (j.outcome === "not_going_ahead") return "Not going ahead.";
  if (j.status === "closed") return "Sorted by our team.";
  return j.followup_sent_at ? "Asked how it went. No answer yet." : "Sent to three fencers. We ask how it went after two weeks.";
}

export default async function FencingJobsPage() {
  if (!isPracticeMode()) {
    const access = await getStaffAccess();
    if (!access.ok && access.reason === "not_signed_in") redirect("/signin?next=/dashboard/admin/fencing-jobs");
    if (!access.ok) return <NotAllowed message={access.message} />;
  }
  const list = await fencingJobs();
  const rows = [...list.rows].sort((a, b) => Number(waiting(b)) - Number(waiting(a)));
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Fencing jobs</h1>
        <Link href="/dashboard" className="text-sm underline">
          ← Dashboard
        </Link>
      </div>
      <FencingJobsPanel list={list} linkToAll={false} />
      <ul className="mt-6 space-y-3">
        {rows.map((j) => {
          const mobile = j.mobile ? parseAuMobile(j.mobile) : null;
          return (
            <li key={j.id} className={`rounded-xl border p-4 ${waiting(j) ? "border-amber-400 bg-amber-50" : "border-neutral-200 bg-white"}`}>
              <p className="text-lg font-bold text-neutral-900">
                {j.skill ? skillLabel(j.skill) : "Not sure what fence"}, {[townFor(j.postcode), j.postcode].filter(Boolean).join(" ")}
              </p>
              <p className="text-sm text-neutral-600">
                {j.reference}, posted {plainDate(sydneyDate(new Date(j.created_at)))}
              </p>
              {j.details && <p className="mt-1 text-base text-neutral-800">&ldquo;{j.details}&rdquo;</p>}
              <p className="mt-2 text-base font-semibold text-neutral-900">{whatHappened(j)}</p>
              {j.fencers.length > 0 && <p className="text-base text-neutral-700">{j.fencers.join(", ")}</p>}
              {waiting(j) && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  {mobile && (
                    <a href={`tel:${mobile.e164}`} className="flex min-h-12 items-center justify-center rounded-lg bg-green-700 px-4 text-base font-bold text-white">
                      Ring the farmer {mobile.display}
                    </a>
                  )}
                  <form action={markSorted}>
                    <input type="hidden" name="id" value={j.id} />
                    <button type="submit" className="min-h-12 w-full rounded-lg border border-neutral-400 bg-white px-4 text-base font-semibold">
                      Sorted
                    </button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
        {rows.length === 0 && list.state === "ok" && (
          <li className="rounded-xl border border-dashed border-neutral-300 p-5 text-base text-neutral-700">No jobs posted yet.</li>
        )}
      </ul>
    </div>
  );
}
