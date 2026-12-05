// /for-contractors/welcome — where a contractor lands after creating an
// account from /for-contractors. Fires the contractor_signup conversion
// (GA4 sign_up / Meta CompleteRegistration, only if those tags exist) for
// accounts created in the last day, so an old account signing in again
// doesn't count. noindex.
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import ConversionEvent from "@/components/ConversionEvent";

export const metadata: Metadata = {
  title: "Welcome | Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;

/** Created in the last day: a sign-up, not an old account signing in again. */
function isNewAccount(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() < NEW_ACCOUNT_MS;
}

export default async function ContractorWelcomePage() {
  const supa = createClient();
  const { data } = await supa.auth.getUser();
  if (!data.user) redirect(`/signup?next=${encodeURIComponent("/for-contractors/welcome")}`);

  const isNew = isNewAccount(data.user.created_at);
  // Not the account id: a one-way tag, so the ad platforms never see who it is.
  const reference = `SU-${createHash("sha256").update(data.user.id).digest("hex").slice(0, 10).toUpperCase()}`;

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      {isNew && <ConversionEvent name="contractor_signup" reference={reference} category="fencing-contractor" />}
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">You&apos;re in. Now get on the map.</h1>
      <p className="mt-2 text-base text-neutral-700">
        Farmers near you get to see your business, and you get an email when they post a fencing job in your area.
      </p>
      <ol className="mt-6 space-y-4">
        <li className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="font-semibold">Already listed? Claim it</p>
          <p className="mt-1 text-sm text-neutral-600">Search your business name and press &ldquo;Claim free&rdquo;.</p>
          <Link href="/for-contractors#fc-q" className="mt-3 inline-block text-sm font-semibold text-emerald-800 underline">
            Find my business
          </Link>
        </li>
        <li className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="font-semibold">Not listed? Add your business</p>
          <p className="mt-1 text-sm text-neutral-600">Your business name, the area you work and how to reach you. Post in under a minute.</p>
          <Link
            href="/post/service/offering"
            className="mt-3 inline-block rounded-xl bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800"
          >
            Add my business
          </Link>
        </li>
        <li className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="font-semibold">See jobs farmers have posted</p>
          <Link
            href="/services/fencing-contractor?direction=requesting"
            className="mt-2 inline-block text-sm font-semibold text-emerald-800 underline"
          >
            Fencing jobs
          </Link>
        </li>
      </ol>
    </div>
  );
}
