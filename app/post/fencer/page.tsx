// /post/fencer: a fencer adds themselves, no account. Until the database step
// has been run it sends people to the existing "add your business" form.
import Link from "next/link";
import { redirect } from "next/navigation";
import { workTablesReady } from "@/lib/fencing-job-server";
import { isPracticeMode } from "@/lib/practice-mode";
import WorkerForm from "@/app/post/worker/WorkerForm";
import { FENCING_WORK } from "@/lib/work-types";

export const metadata = {
  title: "Do you build fences? Add yourself — Outback Connections",
  description: "Tell farmers what fencing you do and how far you travel. Free, no sign-in, two minutes.",
};
export const dynamic = "force-dynamic";

export default async function AddFencerPage() {
  if (!(await workTablesReady())) redirect("/post/service/offering");
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Do you build fences? Add yourself</h1>
      <p className="mt-1 text-lg text-neutral-700">Two minutes. Free, and no sign-in.</p>
      {isPracticeMode() && (
        <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: have a go. Nothing is saved.
        </p>
      )}
      <noscript>
        <p className="mt-3 text-base">This form needs JavaScript. You can email help@outbackconnections.com.au instead.</p>
      </noscript>
      <div className="mt-5">
        <WorkerForm work={[FENCING_WORK]} />
      </div>
      <p className="mt-6 text-base text-neutral-700">
        Want it taken down later? Email help@outbackconnections.com.au. See{" "}
        <Link href="/privacy" className="underline">
          how we handle your details
        </Link>
        .
      </p>
    </div>
  );
}
