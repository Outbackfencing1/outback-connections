// /post/fencing-job — post a fencing job with no account and no password.
// Closed (sends people to the existing request form) until texts are switched
// on; see lib/job-form.ts.
import { redirect } from "next/navigation";
import { jobFormState, REQUEST_FORM_PATH } from "@/lib/job-form";
import { PRACTICE_CODE } from "@/lib/practice-mode";
import JobForm from "./JobForm";

export const metadata = {
  title: "Post a fencing job — Outback Connections",
  description: "Tell us what fence you need and where. We tell up to three confirmed fencers. Free, no account.",
  // Not for search engines until it's open to everyone.
  robots: { index: false, follow: true },
};
export const dynamic = "force-dynamic";

export default async function PostFencingJobPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = jobFormState();
  if (state === "closed") redirect(REQUEST_FORM_PATH);
  const raw = (await searchParams).postcode;
  const postcode = typeof raw === "string" && /^\d{4}$/.test(raw) ? raw : "";
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Post a fencing job</h1>
      <p className="mt-1 text-lg text-neutral-700">We&apos;ll tell the best three fencers. Free, no account.</p>
      {state === "practice" && (
        <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: have a go. The fencers are made up, and nothing is saved or texted.
        </p>
      )}
      {state === "test" && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-base text-amber-950">
          We&apos;re still testing this. Codes only go to our own test phones for now.
        </p>
      )}
      <noscript>
        <p className="mt-3 text-base">
          This form needs JavaScript. You can email your job to help@outbackconnections.com.au instead.
        </p>
      </noscript>
      <div className="relative mt-5">
        <JobForm postcode={postcode} practiceCode={state === "practice" ? PRACTICE_CODE : null} />
      </div>
    </div>
  );
}
