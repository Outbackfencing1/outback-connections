// /dashboard/admin/listed-numbers: numbers found on listed businesses' own
// websites, and requests to fix or remove a listing.
import Link from "next/link";
import { redirect } from "next/navigation";
import { relativeTime } from "@/lib/format";
import { isMissingTable } from "@/lib/db-errors";
import { candidates, due } from "@/lib/published-contact-store";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkNextSites, hideNumber, settleRequest, showMatched } from "./actions";

export const metadata = { title: "Listed numbers — Outback Connections", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const go = "min-h-11 rounded-xl bg-green-700 px-4 text-base font-bold text-white hover:bg-green-800";
const quiet = "min-h-11 rounded-xl border border-neutral-400 bg-white px-4 text-sm font-semibold text-neutral-900 hover:border-green-700";
const KIND: Record<string, string> = { take_down: "Take it down", hide_number: "Take the number off", fix: "Fix something" };

export default async function ListedNumbersPage() {
  const access = await getStaffAccess();
  if (!access.ok) {
    if (access.reason === "not_signed_in") redirect("/signin?next=/dashboard/admin/listed-numbers");
    return <p className="mx-auto max-w-2xl px-4 py-10">{access.message}</p>;
  }
  const admin = createAdminClient();
  const [list, requests] = admin
    ? await Promise.all([
        candidates(admin),
        admin
          .from("listing_fix_requests")
          .select("id, created_at, kind, message, reply_to, listing:listings(title, slug, status)")
          .is("settled_at", null)
          .order("created_at", { ascending: false })
          .limit(50),
      ])
    : [null, null];

  if (!list || !requests || requests.error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Listed numbers</h1>
        <p className="mt-3 text-base">
          {isMissingTable(requests?.error) || !list ? "This page starts working once its database step has been run." : "Couldn't load that. Try again in a minute."}
        </p>
      </div>
    );
  }

  const { rows, listed } = list;
  const waiting = rows.filter(due).length;
  const noAnswer = rows.filter((r) => r.checked?.result === "no_answer" && !due(r)).length;
  const matched = rows.filter((r) => r.checked?.result === "on_their_site" && !r.checked.removed_at);
  const showing = matched.filter((r) => r.checked?.shown).length;
  const open = (requests.data ?? []) as unknown as {
    id: string;
    created_at: string;
    kind: string;
    message: string | null;
    reply_to: string | null;
    listing: { title: string; slug: string; status: string } | null;
  }[];

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Listed numbers</h1>

      {open.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-bold">Asked to fix or take down ({open.length})</h2>
          <ul className="mt-3 space-y-3">
            {open.map((r) => (
              <li key={r.id} className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                <p className="font-semibold">
                  {KIND[r.kind] ?? r.kind}: {r.listing?.title ?? "a listing"}
                </p>
                <p className="mt-1 text-sm text-neutral-700">
                  {relativeTime(r.created_at)}
                  {r.kind === "take_down" && r.listing?.status === "pending_review" ? ". The page is already hidden." : ""}
                  {r.reply_to ? ` Reply to: ${r.reply_to}` : ""}
                </p>
                {r.message && <p className="mt-2 whitespace-pre-line text-base [overflow-wrap:anywhere]">{r.message}</p>}
                <form action={settleRequest} className="mt-3 flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={r.id} />
                  {r.kind === "take_down" ? (
                    <>
                      <button name="what" value="leave_down" className={go}>
                        Leave it down
                      </button>
                      <button name="what" value="put_back" className={quiet}>
                        Put it back
                      </button>
                    </>
                  ) : (
                    <>
                      <button name="what" value="done" className={go}>
                        Done
                      </button>
                      {r.kind === "hide_number" && (
                        <button name="what" value="put_back" className={quiet}>
                          Put it back
                        </button>
                      )}
                    </>
                  )}
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-bold">Numbers on their own website</h2>
        <p className="mt-1 text-base text-neutral-700">
          We only show a number when it&apos;s on the business&apos;s own site. {rows.length} of {listed} listed businesses have a site and a
          number on file.
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ["To look at", waiting],
            ["Matched", matched.length],
            ["Showing", showing],
          ].map(([label, n]) => (
            <div key={label} className="rounded-xl border border-neutral-300 bg-white p-3">
              <dd className="text-2xl font-bold">{n}</dd>
              <dt className="text-sm text-neutral-700">{label}</dt>
            </div>
          ))}
        </dl>
        {noAnswer > 0 && <p className="mt-2 text-sm text-neutral-700">{noAnswer} didn&apos;t answer. We&apos;ll try those again tomorrow.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {waiting > 0 && (
            <form action={checkNextSites}>
              <button className={go}>Look at the next {Math.min(10, waiting)} websites</button>
            </form>
          )}
          {access.isAdmin && matched.length > showing && (
            <form action={showMatched}>
              <button className={quiet}>Show the {matched.length - showing} matched numbers to everyone</button>
            </form>
          )}
        </div>
        <ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
          {matched.map((r) => (
            <li key={r.business_id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Link href={`/services/listing/${r.slug}`} className="font-semibold underline">
                  {r.title}
                </Link>
                <p className="text-sm text-neutral-700">
                  {r.checked!.phone} on{" "}
                  <a href={r.checked!.page_url!} target="_blank" rel="nofollow noopener noreferrer" className="underline">
                    their page
                  </a>
                  . {r.checked!.shown ? "Showing." : "Not showing."}
                </p>
              </div>
              <form action={hideNumber} className="shrink-0">
                <input type="hidden" name="business_id" value={r.business_id} />
                <button className={quiet}>Never show</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
