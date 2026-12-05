// /post/claim?t=<signed token> — attach a job posted without an account to
// the account the poster has just created or signed in to. Reached from the
// confirmation page or the poster's own email copy, after sign-up. GET only
// shows a button; the change happens in a server action (POST), so a link
// prefetcher can't attach a job to whoever happens to be signed in.
// Token: lib/signed-tokens.ts, purpose "guest_manage", l = listings.id, 30 days.
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyToken } from "@/lib/signed-tokens";
import { setFlash } from "@/lib/posting";

export const metadata: Metadata = {
  title: "Add your job to your account | Outback Connections",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const dynamic = "force-dynamic";

function listingIdFrom(token: string): string | null {
  const v = verifyToken(token);
  if (!v.ok || v.payload.p !== "guest_manage" || !v.payload.l) return null;
  return /^[0-9a-f-]{36}$/i.test(v.payload.l) ? v.payload.l : null;
}

async function claimGuestPost(formData: FormData): Promise<void> {
  "use server";
  const token = String(formData.get("t") ?? "");
  const listingId = listingIdFrom(token);
  const supa = createClient();
  const { data: auth } = await supa.auth.getUser();
  if (!auth.user) redirect(`/signin?next=${encodeURIComponent(`/post/claim?t=${token}`)}`);
  const admin = createAdminClient();
  if (!listingId || !admin) redirect(`/post/claim?t=${encodeURIComponent(token)}&e=1`);

  // Only a quick-form row that nobody owns yet.
  const { data: updated, error } = await admin
    .from("listings")
    .update({ user_id: auth.user.id })
    .eq("id", listingId)
    .is("user_id", null)
    .eq("data_source", "manual")
    .eq("metadata->>posted_via", "quick_form")
    .select("id, title")
    .maybeSingle();
  if (error || !updated) {
    if (error) console.error("[post/claim] update failed:", error.message);
    redirect(`/post/claim?t=${encodeURIComponent(token)}&e=1`);
  }
  await admin
    .from("guest_post_contacts")
    .update({ claimed_user_id: auth.user.id, claimed_at: new Date().toISOString() })
    .eq("listing_id", listingId);
  await setFlash(`Added to your account: ${updated.title}`);
  redirect("/dashboard/listings");
}

export default async function ClaimGuestPostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const failed = sp.e === "1";
  const listingId = token ? listingIdFrom(token) : null;

  if (!listingId) {
    return (
      <Shell heading="That link isn't valid any more">
        <p>
          Nothing was changed. Links to manage a job work for 30 days. Email{" "}
          <a className="underline" href="mailto:help@outbackconnections.com.au">
            help@outbackconnections.com.au
          </a>{" "}
          with your job reference and we&apos;ll sort it out.
        </p>
      </Shell>
    );
  }

  const supa = createClient();
  const { data: auth } = await supa.auth.getUser();
  if (!auth.user) redirect(`/signup?next=${encodeURIComponent(`/post/claim?t=${token}`)}`);

  const admin = createAdminClient();
  const { data: listing } = admin
    ? await admin.from("listings").select("title, user_id").eq("id", listingId).maybeSingle()
    : { data: null };

  if (listing?.user_id === auth.user.id) {
    return (
      <Shell heading="This job is already on your account">
        <p>
          <Link href="/dashboard/listings" className="underline">
            Go to your listings
          </Link>
        </p>
      </Shell>
    );
  }
  if (!listing || listing.user_id) {
    return (
      <Shell heading="We couldn't add that job">
        <p>
          It may have been taken down, or added to another account already. Email{" "}
          <a className="underline" href="mailto:help@outbackconnections.com.au">
            help@outbackconnections.com.au
          </a>{" "}
          if that doesn&apos;t sound right.
        </p>
      </Shell>
    );
  }

  return (
    <Shell heading="Add this job to your account">
      <p>
        <span className="font-semibold">{listing.title}</span>
      </p>
      <p className="mt-2">Once it&apos;s on your account you can edit it, renew it or close it from your listings page.</p>
      {failed && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-red-900">
          Something went wrong and nothing was changed. Please try again.
        </p>
      )}
      <form action={claimGuestPost} className="mt-4">
        <input type="hidden" name="t" value={token} />
        <button
          type="submit"
          className="rounded-xl bg-emerald-700 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-800"
        >
          Add it to my account
        </button>
      </form>
    </Shell>
  );
}

function Shell({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
      <div className="mt-4 text-base text-neutral-800">{children}</div>
    </div>
  );
}
