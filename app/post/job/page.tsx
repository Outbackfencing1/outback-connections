import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { checkPostingGuard } from "@/lib/posting";
import StaffPostNotice from "@/components/posting/StaffPostNotice";
import PostJobForm from "@/components/posting/PostJobForm";
import { postJob } from "./actions";
import QuickJobForm from "@/components/posting/QuickJobForm";
import { postQuickJob } from "../quick-actions";
import { pickUtm } from "@/lib/utm";
import { turnstileSiteKey } from "@/lib/turnstile";
import { resolveQuickCategory } from "@/lib/guest-post";
import { socialMeta } from "@/lib/seo";

export const metadata = {
  title: "Post a rural job free — no account | Outback Connections",
  description:
    "Hiring on the farm? Post a rural job free in under a minute, no account needed. Or list your skills, licences and availability. Direct contact, no fees.",
  alternates: { canonical: "/post/job" },
  ...socialMeta({
    title: "Post a rural job free — no account needed",
    description: "Post in under a minute. Workers and contractors contact you directly. Free, no fees.",
    path: "/post/job",
  }),
};

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function PostJobPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const sp = (await searchParams) ?? {};
  const rawDir = Array.isArray(sp.direction) ? sp.direction[0] : sp.direction;
  const direction = rawDir === "available_for_work" ? "available_for_work" : "hiring";
  const isWorker = direction === "available_for_work";

  const guard = await checkPostingGuard();
  if (!guard.ok && guard.reason === "not_signed_in" && isWorker) {
    // A worker profile needs an account (it's edited and kept up to date).
    redirect(`/signin?next=${encodeURIComponent("/post/job?direction=available_for_work")}`);
  }
  if (!guard.ok && guard.reason === "not_signed_in") {
    // Hiring, signed out: the no-account quick form.
    const supaAnon = createClient();
    const { data: jobCats } = await supaAnon
      .from("categories")
      .select("id, slug, label")
      .eq("pillar", "jobs")
      .eq("active", true)
      .order("sort_order");
    const wanted = typeof sp.category === "string" ? sp.category : "";
    const cat = resolveQuickCategory("job", wanted, jobCats ?? []);
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Post a job free</h1>
        <p className="mt-2 text-base text-neutral-700">
          No account, no fees. Post in under a minute. Workers and contractors contact you directly.
        </p>
        <div className="mt-6">
          <QuickJobForm
            action={postQuickJob}
            kind="job"
            category={cat?.slug ?? "jobs-other"}
            utm={pickUtm(sp)}
            turnstileSiteKey={turnstileSiteKey()}
            descriptionLabel="What's the job?"
            descriptionPlaceholder="e.g. Station hand for harvest, 6 weeks from November, must have a manual licence, accommodation provided"
            submitLabel="Post my job"
          />
        </div>
        <p className="mt-8 text-sm text-neutral-600">
          Already have an account?{" "}
          <Link href={`/signin?next=${encodeURIComponent("/post/job")}`} className="underline">
            Sign in
          </Link>{" "}
          to post with pay, start date and tickets.
        </p>
      </div>
    );
  }
  if (!guard.ok) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">
          {isWorker ? "List your skills & availability" : "Post a job"}
        </h1>
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Can&apos;t post yet</p>
          <p className="mt-2">{guard.message}</p>
        </div>
        <p className="mt-8 text-sm">
          <Link href="/post" className="underline">
            ← Back to post hub
          </Link>
        </p>
      </div>
    );
  }

  const supa = createClient();
  const { data: cats } = await supa
    .from("categories")
    .select("id, slug, label")
    .eq("pillar", "jobs")
    .eq("active", true)
    .order("sort_order");

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight">
        {isWorker ? "List your skills & availability" : "Post a job or list your skills"}
      </h1>
      <StaffPostNotice kind="job" />
      <p className="mt-2 text-sm text-neutral-700">
        {isWorker
          ? "Put your tickets, machinery experience, rate, and availability on the board so farmers and contractors can find you directly. 100% free."
          : "Free to post a job or list yourself as available for work. Direct contact, no lead fees, ever."}
      </p>

      <div className="mt-8">
        <PostJobForm
          categories={cats ?? []}
          action={postJob}
          defaults={{ direction }}
        />
      </div>

      <p className="mt-10 text-xs text-neutral-500">
        <Link href="/post" className="underline">
          ← Back to post hub
        </Link>
      </p>
    </div>
  );
}
