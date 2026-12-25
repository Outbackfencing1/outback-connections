// /dashboard/calendar: sends an owner straight to their own calendar. Makes the
// private link the first time. With more than one profile, they pick.
import Link from "next/link";
import { redirect } from "next/navigation";
import { quietLinkClass } from "@/lib/link-classes";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { calendarToken } from "@/lib/work-calendar-store";

export const metadata = { title: "Your calendar — Outback Connections", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function MyCalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/signin?next=/dashboard/calendar");

  // Only profiles this person owns. The link is made after that check, never before.
  const { data: rows } = await supabase
    .from("listings")
    .select("id, title")
    .eq("user_id", data.user.id)
    .eq("kind", "service_offering")
    .eq("status", "active")
    .order("created_at")
    .limit(20);
  const mine = (rows ?? []) as { id: string; title: string }[];
  const asked = (await searchParams).listing;
  const one = mine.length === 1 ? mine[0] : mine.find((l) => l.id === asked);
  if (one) {
    const admin = createAdminClient();
    const token = admin && (await calendarToken(admin, one.id));
    if (token) redirect(`/c/${token}`);
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Your calendar</h1>
      {one ? (
        <p className="mt-3 text-base text-neutral-800">We couldn&apos;t open it just now. Try again in a few minutes.</p>
      ) : mine.length > 1 ? (
        <ul className="mt-4 space-y-3">
          {mine.map((l) => (
            <li key={l.id}>
              <Link href={`/dashboard/calendar?listing=${l.id}`} prefetch={false} className={quietLinkClass}>
                {l.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="mt-3 text-base text-neutral-800">
            A calendar goes with a profile. Find your business and take over its page, or add yourself.
          </p>
          <div className="mt-4 space-y-3">
            <Link href="/services/fencing-contractor" className={quietLinkClass}>
              Find my business
            </Link>
            <Link href="/post" className={quietLinkClass}>
              Add myself
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
