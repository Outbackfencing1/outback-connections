import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { checkPostingGuard } from "@/lib/posting";
import PostServiceForm from "@/components/posting/PostServiceForm";
import QuickJobForm from "@/components/posting/QuickJobForm";
import { postServiceRequest } from "./actions";
import { postQuickJob } from "../../quick-actions";
import { pickUtm } from "@/lib/utm";
import { turnstileSiteKey } from "@/lib/turnstile";
import { resolveQuickCategory } from "@/lib/guest-post";
import { socialMeta } from "@/lib/seo";

// Crawlable on purpose: it is the page a farmer searching "fencing contractor
// near me" should land on, and it has its own content. The confirmation page
// (/post/posted) is noindex. See HANDOFF.md, 5 Dec 2026.
export const metadata: Metadata = {
  title: "Post a fencing job free — no account | Outback Connections",
  description:
    "Need a fencer? Post your fencing job free in under a minute: no account, no fees. Fencing contractors in your area see it and contact you directly.",
  alternates: { canonical: "/post/service/request" },
  ...socialMeta({
    title: "Post a fencing job free — no account needed",
    description: "Post in under a minute. Fencing contractors in your area contact you directly. Free, no fees.",
    path: "/post/service/request",
  }),
};

export const dynamic = "force-dynamic";

export default async function PostServiceRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const wanted = typeof sp.category === "string" ? sp.category : "";
  const guard = await checkPostingGuard({ skipAccountAge: true });

  if (!guard.ok && guard.reason !== "not_signed_in") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Post a job</h1>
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
    .eq("pillar", "services")
    .eq("active", true)
    .order("sort_order");

  // Signed out: the no-account quick form (QR codes, ads, home page button).
  if (!guard.ok) {
    const cat = resolveQuickCategory("service_request", wanted, cats ?? []);
    const isFencing = !cat || cat.slug === "fencing-contractor";
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {isFencing ? "Post your fencing job free" : `Post a job: ${cat.label.toLowerCase()}`}
        </h1>
        <p className="mt-2 text-base text-neutral-700">
          No account, no fees. Post in under a minute.{" "}
          {isFencing ? "Fencing contractors in your area contact you directly." : "Businesses in your area contact you directly."}
        </p>
        <div className="mt-6">
          <QuickJobForm
            action={postQuickJob}
            kind="service_request"
            category={cat?.slug ?? "fencing-contractor"}
            utm={pickUtm(sp)}
            turnstileSiteKey={turnstileSiteKey()}
            descriptionLabel={isFencing ? "What fencing do you need?" : "What do you need done?"}
            descriptionPlaceholder={
              isFencing
                ? "e.g. 2 km of boundary fence, plain wire and star pickets, flat country, want it done before March"
                : "What the job is, roughly how big, and when you need it done"
            }
            submitLabel={isFencing ? "Post my fencing job" : "Post my job"}
          />
        </div>
        <p className="mt-8 text-sm text-neutral-600">
          Already have an account?{" "}
          <Link href={`/signin?next=${encodeURIComponent(`/post/service/request${wanted ? `?category=${encodeURIComponent(wanted)}` : ""}`)}`} className="underline">
            Sign in
          </Link>{" "}
          to post with more detail.
        </p>
      </div>
    );
  }

  const preselected = (cats ?? []).find((c) => c.slug === wanted);
  const isFencing = preselected?.slug === "fencing-contractor";

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight">
        {isFencing ? "Got a fencing job?" : "Request a service"}
      </h1>
      <p className="mt-2 text-sm text-neutral-700">
        {isFencing
          ? "Describe the fence: roughly how far, what type, where, and when. Fencing contractors listed in your region are told straight away, and anyone browsing can see it too."
          : "Need a bore pump fixed, a mob mustered, a drone spray? Describe the job and let providers come to you."}
      </p>
      <p className="mt-1 text-xs text-neutral-500">
        Free. Your contact details are only shown to signed-in users. You can close it any time.
      </p>

      <div className="mt-8">
        <PostServiceForm
          categories={cats ?? []}
          action={postServiceRequest}
          mode="requesting"
          defaults={preselected ? { category_id: preselected.id } : undefined}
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
