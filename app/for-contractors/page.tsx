// /for-contractors — the contractor door. Where the /fencer QR code on order
// inserts and contractor ads land (lib/short-links.ts). Two ways in: find
// and claim the listing we already have, or create a free account and add
// the business. Campaign tags on the URL ride into the sign-up link; the
// tags are saved at sign-up (lib/signup-attribution.ts) and the sign_up
// conversion fires on /for-contractors/welcome.
import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { pickUtm, utmQuery } from "@/lib/utm";
import { socialMeta } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Fencing contractors: get farm fencing jobs free | Outback Connections",
  description:
    "Fencing contractor? Get told when a farmer near you posts a fencing job. Claim your free listing or add your business. No lead fees, no commission.",
  alternates: { canonical: "/for-contractors" },
  ...socialMeta({
    title: "Fencing contractor? Get farm fencing jobs free",
    description: "Claim your free listing and hear about fencing jobs farmers post near you. No lead fees, no commission.",
    path: "/for-contractors",
  }),
};

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => ((Array.isArray(v) ? v[0] : v) ?? "").trim();

/** Escape LIKE wildcards and PostgREST filter punctuation in a typed name. */
function likeSafe(q: string): string {
  return q.replace(/[\\%_]/g, (m) => `\\${m}`).replace(/[,()*]/g, " ").trim();
}

export default async function ForContractorsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const utm = pickUtm(sp);
  const q = one(sp.q).slice(0, 80);
  const welcome = "/for-contractors/welcome";
  const signupHref = `/signup${utmQuery(utm, { next: welcome })}`;
  const signinHref = `/signin?next=${encodeURIComponent(welcome)}`;

  let results: { id: string; trading_name: string; suburb: string | null; postcode: string | null; claim_status: string }[] = [];
  if (q.length >= 2) {
    const supa = createClient();
    const { data } = await supa
      .from("businesses")
      .select("id, trading_name, suburb, postcode, claim_status")
      .eq("status", "active")
      .ilike("trading_name", `%${likeSafe(q)}%`)
      .order("trading_name")
      .limit(10);
    results = data ?? [];
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-800">For fencing contractors</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Fencing contractor? Get jobs free.</h1>
      <p className="mt-3 text-lg text-neutral-700">
        Farmers post fencing jobs here. Claim your free listing and we email you when one is posted in your area. The
        farmer&apos;s number is on the job: you call them direct.
      </p>
      <ul className="mt-4 space-y-1 text-base text-neutral-800">
        <li>✓ Free to list, free to claim</li>
        <li>✓ No lead fees, no commission, no contracts</li>
        <li>✓ Set up in under a minute</li>
      </ul>

      <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">1. Already listed? Find your business</h2>
        <p className="mt-1 text-sm text-neutral-600">
          We list fencing contractors we found online so farmers can reach them. If you&apos;re one, claim it free.
        </p>
        <form method="get" action="/for-contractors" className="mt-3 flex gap-2">
          {Object.entries(utm).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <label htmlFor="fc-q" className="sr-only">
            Business name
          </label>
          <input
            id="fc-q"
            name="q"
            defaultValue={q}
            placeholder="Your business name"
            autoComplete="organization"
            className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-3 py-3 text-base"
          />
          <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-3 text-base font-semibold text-white">
            Search
          </button>
        </form>
        {q.length >= 2 && (
          <div className="mt-4">
            {results.length === 0 ? (
              <p className="text-sm text-neutral-700">
                No business called &ldquo;{q}&rdquo; yet. Add yours below, it&apos;s free.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200">
                {results.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{b.trading_name}</p>
                      <p className="text-xs text-neutral-600">
                        {[b.suburb, b.postcode].filter(Boolean).join(" ") || "Location not set"}
                      </p>
                    </div>
                    {b.claim_status === "unclaimed" ? (
                      <Link
                        href={`/claim/${b.id}`}
                        className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        Claim free
                      </Link>
                    ) : (
                      <span className="shrink-0 text-xs text-neutral-500">Already claimed</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">2. Not listed? Add your business free</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Create a free account, then add your business and the area you work. Post in under a minute.
        </p>
        <p className="mt-3 flex flex-wrap gap-3">
          <Link
            href={signupHref}
            className="rounded-xl bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800"
          >
            Create a free account
          </Link>
          <Link href={signinHref} className="rounded-xl border border-neutral-300 px-5 py-3 text-base font-semibold">
            I have an account
          </Link>
        </p>
      </section>

      <p className="mt-8 text-sm text-neutral-700">
        Want to see what&apos;s been posted?{" "}
        <Link href="/services/fencing-contractor?direction=requesting" className="underline">
          Fencing jobs farmers have posted
        </Link>
        .
      </p>
      <p className="mt-2 text-xs text-neutral-500">
        Outback Connections is run by Outback Fencing &amp; Steel Supplies. Listing and claiming are free; we never take a cut
        of your work.
      </p>
    </div>
  );
}
