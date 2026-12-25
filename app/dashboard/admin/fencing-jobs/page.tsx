// /dashboard/admin/fencing-jobs — staff and admins. The steps counted, what's
// waiting for our OK, then every job. Personal details: never public.
import Link from "next/link";
import { redirect } from "next/navigation";
import FencingJobsPanel from "@/components/admin/FencingJobsPanel";
import { plainDate, skillLabel, sydneyDate } from "@/lib/fencers";
import { dollars } from "@/lib/fencing-job-intake";
import { fencingJobs, type JobListRow } from "@/lib/fencing-job-list";
import { capital, jobWork, placeOf, replyLine } from "@/lib/job-messages";
import { isPracticeMode } from "@/lib/practice-mode";
import { getStaffAccess } from "@/lib/staff-access";
import { isFencingWork, workLabel } from "@/lib/work-types";
import { decideFencer, decidePhotos, decideRating, okAnswer, undoConfirm } from "./actions";

export const metadata = { title: "Jobs — Outback Connections", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const yes = "min-h-12 rounded-lg bg-green-700 px-5 text-base font-bold text-white";
const quiet = "min-h-12 rounded-lg border border-neutral-400 bg-white px-4 text-base font-semibold text-neutral-900";

function whatHappened(j: JobListRow): string {
  if (j.outcome === "done") {
    const bits = [
      j.finished_by ? `by ${j.finished_by}` : "by someone else",
      j.outcome_metres ? `${j.outcome_metres.toLocaleString("en-AU")} m` : null,
      j.outcome_cost ? dollars(Number(j.outcome_cost)) : null,
    ].filter(Boolean);
    return `Done ${bits.join(", ")}`;
  }
  if (j.outcome === "not_yet") return "Not done yet, the farmer says";
  if (j.outcome === "not_going_ahead") return "Not going ahead";
  if (j.fencers.length === 0) return j.board_at ? "Nobody close enough, on the jobs board" : "Nobody close enough";
  if (j.replied) return "Somebody has answered";
  return j.texted ? "Farmer tapped Text or Call, no answer yet" : "Farmer hasn't tapped Text or Call yet";
}

function Photos({ photos }: { photos: { id: string; url: string }[] }) {
  if (photos.length === 0) return null;
  return (
    <ul className="mt-3 grid grid-cols-3 gap-2">
      {photos.map((p) => (
        <li key={p.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt="Photo waiting for your OK" className="aspect-square w-full rounded-lg object-cover" />
          <form action={decidePhotos}>
            <input type="hidden" name="photo_id" value={p.id} />
            <button type="submit" className="min-h-11 w-full text-sm font-semibold text-red-800 underline">
              Delete
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default async function FencingJobsPage() {
  if (!isPracticeMode()) {
    const access = await getStaffAccess();
    if (!access.ok && access.reason === "not_signed_in") redirect("/signin?next=/dashboard/admin/fencing-jobs");
    if (!access.ok) {
      return (
        <div className="mx-auto max-w-2xl px-4 py-10">
          <h1 className="text-2xl font-bold tracking-tight">Jobs</h1>
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-base text-amber-900">{access.message}</p>
        </div>
      );
    }
  }
  const list = await fencingJobs();
  const odd = list.rows.flatMap((j) => j.fencers.filter((f) => f.needs_check).map((f) => ({ j, f })));
  const waiting = list.waiting.length + list.photos.length + list.ratings.length + odd.length;
  const box = "rounded-xl border border-amber-400 bg-amber-50 p-4";
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Jobs</h1>
        <Link href="/dashboard" className="text-sm underline">
          ← Dashboard
        </Link>
      </div>
      <FencingJobsPanel list={list} linkToAll={false} />

      {waiting > 0 && (
        <section aria-labelledby="waiting" className="mt-8">
          <h2 id="waiting" className="text-xl font-bold text-neutral-900">
            Waiting for your OK
          </h2>
          <ul className="mt-3 space-y-3">
            {list.waiting.map((w) => (
              <li key={w.listing_id} className={box}>
                <p className="text-lg font-bold text-neutral-900">{w.name} added themselves</p>
                <p className="text-base text-neutral-800">
                  {placeOf(w.postcode)}, up to {w.travel_km} km. {w.mobile}
                </p>
                <p className="text-base text-neutral-800">{[...w.work.filter((k) => !isFencingWork(k)).map(workLabel), ...w.skills.map(skillLabel)].join(", ")}</p>
                {w.about && <p className="text-base text-neutral-800 [overflow-wrap:anywhere]">&ldquo;{w.about}&rdquo;</p>}
                {w.already_listed && (
                  <p className="mt-1 text-base font-semibold text-amber-950">This mobile is already on a listing. OK updates that one.</p>
                )}
                <Photos photos={w.photos} />
                <form action={decideFencer} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="listing_id" value={w.listing_id} />
                  <button type="submit" name="ok" value="yes" className={yes}>
                    OK, put them up
                  </button>
                  <button type="submit" name="ok" value="no" className={quiet}>
                    No, delete it
                  </button>
                </form>
              </li>
            ))}
            {list.photos.map((p) => (
              <li key={p.listing_id} className={box}>
                <p className="text-lg font-bold text-neutral-900">Photos from {p.name}</p>
                <Photos photos={p.photos} />
                <form action={decidePhotos} className="mt-3">
                  <input type="hidden" name="listing_id" value={p.listing_id} />
                  <button type="submit" className={yes}>
                    {p.photos.length === 1 ? "OK, show it" : "OK, show them"}
                  </button>
                </form>
              </li>
            ))}
            {list.ratings.map((r) => (
              <li key={r.job_id} className={box}>
                <p className="text-lg font-bold text-neutral-900">
                  {r.stars} out of 5 for {r.name}
                </p>
                {r.words && <p className="text-base text-neutral-800 [overflow-wrap:anywhere]">&ldquo;{r.words}&rdquo;</p>}
                <p className="text-sm text-neutral-700">{r.signed}. They posted a job and {r.name} answered it.</p>
                <form action={decideRating} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="job_id" value={r.job_id} />
                  <button type="submit" name="ok" value="yes" className={yes}>
                    OK, show it
                  </button>
                  <button type="submit" name="ok" value="no" className={quiet}>
                    No, leave it out
                  </button>
                </form>
              </li>
            ))}
            {odd.map(({ j, f }) => (
              <li key={j.id + f.listing_id} className={box}>
                <p className="text-lg font-bold text-neutral-900">Is this really {f.title}?</p>
                <p className="text-base text-neutral-800">
                  They answered {j.reference} from the same phone or internet connection that posted it
                  {f.reply ? `: ${replyLine(f.reply)}` : ""}. Leave it here if you&apos;re not sure.
                </p>
                <form action={okAnswer} className="mt-3">
                  <input type="hidden" name="job_id" value={j.id} />
                  <input type="hidden" name="listing_id" value={f.listing_id} />
                  <button type="submit" className={yes}>
                    OK, confirm them
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="all-jobs" className="mt-8">
        <h2 id="all-jobs" className="text-xl font-bold text-neutral-900">
          Every job
        </h2>
        <ul className="mt-3 space-y-3">
          {list.rows.map((j) => (
            <li key={j.id} className="rounded-xl border border-neutral-200 bg-white p-4">
              <p className="text-lg font-bold text-neutral-900">
                {capital(jobWork(j))}, {placeOf(j.postcode)}
              </p>
              <p className="text-sm text-neutral-600">
                {j.board_at ? "On the jobs board. " : ""}
                {j.reference}, posted {plainDate(sydneyDate(new Date(j.created_at)))}
                {j.materials_asked ? ", asked Daryl for a materials price" : ""}
              </p>
              {j.notes && <p className="text-base text-neutral-800 [overflow-wrap:anywhere]">{j.notes}</p>}
              <p className="mt-2 text-base font-semibold text-neutral-900">{whatHappened(j)}</p>
              {j.fencers.length > 0 && (
                <ul className="mt-1 text-base text-neutral-700">
                  {j.fencers.map((f) => (
                    <li key={f.listing_id}>
                      {f.title}: {f.reply ? replyLine(f.reply) : f.texted ? "tapped Text or Call" : "not contacted"}
                      {f.finished ? ", says it's finished" : ""}
                    </li>
                  ))}
                </ul>
              )}
              {j.fencers.some((f) => f.reply && !f.needs_check) && (
                <details className="mt-1">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm text-neutral-600 underline">Wrong person answered?</summary>
                  {j.fencers
                    .filter((f) => f.reply && !f.needs_check)
                    .map((f) => (
                      <form key={f.listing_id} action={undoConfirm} className="mb-2">
                        <input type="hidden" name="listing_id" value={f.listing_id} />
                        <button type="submit" className={quiet}>
                          Take back the confirmation for {f.title}
                        </button>
                      </form>
                    ))}
                </details>
              )}
            </li>
          ))}
          {list.rows.length === 0 && list.state === "ok" && (
            <li className="rounded-xl border border-dashed border-neutral-300 p-5 text-base text-neutral-700">No jobs posted yet.</li>
          )}
        </ul>
      </section>
    </div>
  );
}
