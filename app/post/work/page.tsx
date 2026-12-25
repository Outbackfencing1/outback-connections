// /post/work: ask for any rural job, no account and no sign-in. Fencing keeps
// its own form (/post/fencing-job), because a fence has metres and kinds.
import { redirect } from "next/navigation";
import MyJobs from "@/components/fencing/MyJobs";
import { askedFencer, workTablesReady } from "@/lib/fencing-job-server";
import { postWorkHref } from "@/lib/job-form";
import { isPracticeMode } from "@/lib/practice-mode";
import { FENCING_WORK, isFencingWork, isWork } from "@/lib/work-types";
import WorkForm from "./WorkForm";

export const metadata = {
  title: "Get a rural job done — Outback Connections",
  description: "Say what needs doing and where, and see the best three people near you for it. Free, no sign-in.",
};
export const dynamic = "force-dynamic";

export default async function PostWorkPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const postcode = typeof query.postcode === "string" && /^\d{4}$/.test(query.postcode) ? query.postcode : "";
  // They came from one business's page: ask that one first.
  const wanted = await askedFencer(query.for);
  if ((wanted && isFencingWork(wanted.work)) || query.work === FENCING_WORK) {
    redirect(postWorkHref({ work: FENCING_WORK, for: wanted?.slug, postcode }));
  }
  if (!(await workTablesReady())) redirect("/post/service/request");
  const work = wanted?.work ?? (isWork(query.work) ? query.work : null);
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
        {wanted ? `Get a quote from ${wanted.title}` : "What do you need done?"}
      </h1>
      <p className="mt-1 text-lg text-neutral-700">
        {wanted
          ? "Three quick answers, then you text or ring them from your own phone. No sign-in."
          : "A few quick answers, then you see the best three people for it. No sign-in."}
      </p>
      {isPracticeMode() && (
        <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: have a go. The people are made up and nothing is saved.
        </p>
      )}
      <MyJobs />
      <noscript>
        <p className="mt-3 text-base">This form needs JavaScript. You can email your job to help@outbackconnections.com.au instead.</p>
      </noscript>
      <div className="relative mt-5">
        <WorkForm postcode={postcode} work={work} wanted={wanted?.slug ?? null} />
      </div>
    </div>
  );
}
