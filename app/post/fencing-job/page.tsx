// /post/fencing-job: post a fencing job with no account and no sign-in. Until
// the database step has been run it sends people to the existing request form.
import Link from "next/link";
import { redirect } from "next/navigation";
import { askedFencer, fencingTablesReady, jobByFarmerToken } from "@/lib/fencing-job-server";
import { capital, jobWork, placeOf } from "@/lib/job-messages";
import { myJobTokens } from "@/lib/job-cookie";
import { requestFormHref } from "@/lib/job-form";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import JobForm from "./JobForm";

export const metadata = {
  title: "Post a fencing job — Outback Connections",
  description: "Say what fence you need and where, and see the best three fencers for it. Free, no sign-in.",
};
export const dynamic = "force-dynamic";

/** Jobs posted from this phone, so a farmer can get back to one. */
async function MyJobs() {
  const tokens = isPracticeMode() ? [] : await myJobTokens();
  const admin = tokens.length > 0 ? createAdminClient() : null;
  if (!admin) return null;
  const jobs = (await Promise.all(tokens.map((t) => jobByFarmerToken(admin, t)))).filter((j) => j !== null);
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="my-jobs" className="mt-5 rounded-2xl border border-green-200 bg-green-50 p-4">
      <h2 id="my-jobs" className="text-lg font-bold text-neutral-900">
        Jobs you&apos;ve posted
      </h2>
      <ul className="mt-1 divide-y divide-green-200">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/j/${j.farmer_token}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-base">
              <span>
                {capital(jobWork(j))}, {placeOf(j.postcode)}
              </span>
              <span className="shrink-0 font-semibold text-green-800 underline">{j.outcome === "done" ? "Done ✓" : "How did it go?"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function PostFencingJobPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const raw = query.postcode;
  const postcode = typeof raw === "string" && /^\d{4}$/.test(raw) ? raw : "";
  // They came from one fencer's page: ask that one first.
  const wanted = await askedFencer(query.for);
  if (!(await fencingTablesReady())) redirect(requestFormHref(postcode));
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
        {wanted ? `Get a quote from ${wanted.title}` : "Post a fencing job"}
      </h1>
      <p className="mt-1 text-lg text-neutral-700">
        {wanted
          ? "Four quick answers, then you text them from your own phone. The message is written for you. No sign-in."
          : "Four quick answers, then you see the best three fencers. No sign-in."}
      </p>
      {isPracticeMode() && (
        <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: have a go. The fencers are made up and nothing is saved.
        </p>
      )}
      <MyJobs />
      <noscript>
        <p className="mt-3 text-base">This form needs JavaScript. You can email your job to help@outbackconnections.com.au instead.</p>
      </noscript>
      <div className="relative mt-5">
        <JobForm postcode={postcode} wanted={wanted?.slug ?? null} />
      </div>
    </div>
  );
}
