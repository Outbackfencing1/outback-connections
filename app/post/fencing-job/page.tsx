// /post/fencing-job: post a fencing job with no account and no sign-in. Until
// the database step has been run it sends people to the existing request form.
import { redirect } from "next/navigation";
import MyJobs from "@/components/fencing/MyJobs";
import { askedFencer, fencingTablesReady } from "@/lib/fencing-job-server";
import { postWorkHref, requestFormHref } from "@/lib/job-form";
import { isFencingWork } from "@/lib/work-types";
import { isPracticeMode } from "@/lib/practice-mode";
import JobForm from "./JobForm";

export const metadata = {
  title: "Post a fencing job — Outback Connections",
  description: "Say what fence you need and where, and see the best three fencers for it. Free, no sign-in.",
};
export const dynamic = "force-dynamic";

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
  if (wanted && !isFencingWork(wanted.work)) redirect(postWorkHref({ for: wanted.slug, postcode }));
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
