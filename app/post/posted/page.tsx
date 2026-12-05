// /post/posted — after a no-account job post (app/post/quick-actions.ts).
// noindex, no referrer (the URL may carry the signed manage token).
// Query: kind, ref (public reference, already in the listing's own URL),
// t (signed "guest_manage" token, only when URL_SIGNING_SECRET is set).
// A honeypot hit lands here with no ref: same page, no conversion, no link.
import Link from "next/link";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { listingHref } from "@/lib/format";
import { parseQuickKind } from "@/lib/guest-post";
import ConversionEvent from "@/components/ConversionEvent";

export const metadata: Metadata = {
  title: "Job posted | Outback Connections",
  description: "Your job is posted. Contractors in your area will contact you directly.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PostedPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const kind = parseQuickKind(one(sp.kind)) ?? "service_request";
  const ref = one(sp.ref);
  const token = one(sp.t);
  const tail = /^(REQ|JOB)-[A-Z0-9]{8}$/.test(ref) ? ref.slice(4) : null;

  let listing: { title: string; slug: string; kind: string; category: string | null } | null = null;
  if (tail) {
    const admin = createAdminClient();
    if (admin) {
      const { data } = await admin
        .from("listings")
        .select("title, slug, kind, status, metadata, category:categories(slug)")
        .eq("anonymised_id", `LST-${tail}`)
        .maybeSingle();
      const meta = (data?.metadata ?? {}) as Record<string, unknown>;
      if (data && data.status === "active" && meta.posted_via === "quick_form") {
        const cat = Array.isArray(data.category) ? data.category[0] : data.category;
        listing = { title: data.title, slug: data.slug, kind: data.kind, category: cat?.slug ?? null };
      }
    }
  }

  const who = kind === "job" ? "Workers and contractors" : "Contractors";
  const manageHref = token ? `/signup?next=${encodeURIComponent(`/post/claim?t=${token}`)}` : null;

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      {listing && tail && <ConversionEvent name="job_posted" reference={ref} category={listing.category ?? undefined} />}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
        <p className="text-3xl" aria-hidden="true">
          ✓
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-emerald-950">
          Posted — {kind === "job" ? "people" : "contractors"} will contact you
        </h1>
        <p className="mt-2 text-base text-emerald-900">
          {who} in your area can see your job now and will call or text you on the mobile you gave. Keep your phone handy.
        </p>
        {tail && (
          <p className="mt-3 text-sm text-emerald-900">
            Your reference: <span className="font-mono font-semibold">{ref}</span>
          </p>
        )}
        {listing && (
          <p className="mt-4">
            <Link
              href={listingHref(listing.kind, listing.slug)}
              className="inline-block rounded-xl bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800"
            >
              See your job
            </Link>
          </p>
        )}
      </div>

      {manageHref && (
        <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Want to edit or close it later? (optional)</h2>
          <p className="mt-1 text-sm text-neutral-700">
            Create a free account with your email and this job is added to it. We email you a sign-in link; no password
            needed. You don&apos;t have to do this: your job is already live.
          </p>
          <p className="mt-3">
            <Link
              href={manageHref}
              rel="nofollow"
              className="inline-block rounded-xl border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              Create an account to manage this job
            </Link>
          </p>
          <p className="mt-2 text-xs text-neutral-500">This link works for 30 days.</p>
        </section>
      )}

      <section className="mt-6 text-sm text-neutral-700">
        <h2 className="font-semibold text-neutral-900">What happens now</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Your job stays up for 30 days.</li>
          <li>Your first name, postcode and job details are public. Your mobile is shown only to signed-in users.</li>
          <li>
            To take it down or change it, email{" "}
            <a href="mailto:help@outbackconnections.com.au" className="underline">
              help@outbackconnections.com.au
            </a>
            {tail ? ` with your reference ${ref}` : ""}.
          </li>
        </ul>
      </section>

      <p className="mt-8 text-sm">
        <Link href="/" className="underline">
          ← Home
        </Link>
      </p>
    </div>
  );
}
