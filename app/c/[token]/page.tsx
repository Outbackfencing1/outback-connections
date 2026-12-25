// /c/<token>: a contractor's private calendar link. No sign-in: whoever holds
// the link can mark days booked or free, and nothing else. Opening it changes
// nothing.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { sydneyDate } from "@/lib/fencers";
import { isPracticeMode, PRACTICE_CALENDAR } from "@/lib/practice-mode";
import { sampleBySlug, sampleCalendar, SAMPLE_OWNER } from "@/lib/sample-fencers";
import { createAdminClient } from "@/lib/supabase/admin";
import { calendarByToken, calendarFor } from "@/lib/work-calendar-store";
import CalendarEditor from "./CalendarEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your calendar — Outback Connections",
  description: "Tap the days you're booked.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function CalendarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const today = sydneyDate();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "www.outbackconnections.com.au";
  const url = `${host.startsWith("localhost") ? "http" : "https"}://${host}/c/${token}`;

  if (isPracticeMode() && token === PRACTICE_CALENDAR) {
    const owner = sampleBySlug(SAMPLE_OWNER)!;
    return (
      <Frame title={owner.title}>
        <p className="mb-4 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
          Draft: have a go. This isn&apos;t a real business and nothing is saved.
        </p>
        <CalendarEditor token={token} today={today} start={sampleCalendar(today)} slug={owner.slug} url={url} />
      </Frame>
    );
  }

  const admin = createAdminClient();
  const owner = admin && (await calendarByToken(admin, token));
  if (!admin || !owner) notFound();
  return (
    <Frame title={owner.title}>
      <CalendarEditor token={token} today={today} start={await calendarFor(admin, owner.listing_id)} slug={owner.slug} url={url} />
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-5 sm:py-10">
      <p className="text-base text-neutral-700 [overflow-wrap:anywhere]">{title}</p>
      <h1 className="mb-3 text-2xl font-bold tracking-tight sm:text-3xl">When are you booked?</h1>
      {children}
    </div>
  );
}
