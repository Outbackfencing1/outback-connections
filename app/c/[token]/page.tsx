// /c/<token>: a contractor's private calendar link. No sign-in: whoever holds
// the link can mark days booked or free, and change what the page says they do. Opening it changes
// nothing.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { sydneyDate } from "@/lib/fencers";
import { isPracticeMode, PRACTICE_CALENDAR } from "@/lib/practice-mode";
import { sampleBySlug, sampleCalendar, SAMPLE_OWNER } from "@/lib/sample-fencers";
import { createAdminClient } from "@/lib/supabase/admin";
import { calendarByToken, calendarFor } from "@/lib/work-calendar-store";
import { phoneCheckOn } from "@/lib/phone-check";
import { workerByToken } from "@/lib/worker-link";
import CalendarEditor from "./CalendarEditor";
import MyDetails from "./MyDetails";
import WorkerStatus from "./WorkerStatus";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your calendar — Outback Connections",
  description: "Tap the days you're booked.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const isNew = (await searchParams).new === "1";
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
        <WorkerStatus live={!isNew} isNew={isNew} canCheck={false} token={token} />
        <CalendarEditor token={token} today={today} start={sampleCalendar(today)} slug={owner.slug} url={url} />
        <MyDetails token={token} postcode={owner.postcode} details={{ work_types: owner.work_types, skills: owner.skills, travel_km: owner.travel_km, about: owner.about }} />
      </Frame>
    );
  }

  const admin = createAdminClient();
  const owner = admin && (await calendarByToken(admin, token));
  if (!admin || !owner) notFound();
  const me = await workerByToken(admin, token);
  return (
    <Frame title={owner.title}>
      {me && <WorkerStatus live={me.live} isNew={isNew} canCheck={!me.live && phoneCheckOn()} token={token} />}
      <CalendarEditor token={token} today={today} start={await calendarFor(admin, owner.listing_id)} slug={owner.slug} url={url} />
      {me && <MyDetails token={token} postcode={me.postcode} details={me.waiting ? { work_types: me.waiting.work ?? [], skills: me.waiting.skills, travel_km: me.waiting.travel_km, about: me.waiting.about } : me.details} />}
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
