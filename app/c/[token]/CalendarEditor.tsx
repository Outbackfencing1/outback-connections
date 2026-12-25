"use client";

// Tap a day, or a whole week. It saves by itself. Made for one thumb: seven
// days across, big enough to hit, and what farmers will read stays on screen.
import Link from "next/link";
import { useRef, useState } from "react";
import { CopyText, OFFLINE, Problem, quietClass } from "@/components/fencing/bits";
import { EDIT_WEEKS, freeLine, longDay, weeksFrom, type WorkCalendar } from "@/lib/work-calendar";
import { saveDays } from "./actions";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const FIRST_WEEKS = 6;

export default function CalendarEditor({
  token,
  today,
  start,
  slug,
  url,
}: {
  token: string;
  today: string;
  start: WorkCalendar | null;
  slug: string;
  url: string;
}) {
  const [booked, setBooked] = useState<ReadonlySet<string>>(() => new Set(start?.booked_days));
  const [toldAt, setToldAt] = useState<string | null>(start?.updated_at ?? null);
  const [saving, setSaving] = useState(0);
  const [problem, setProblem] = useState<string>();
  const [all, setAll] = useState(false);
  // One save at a time, in the order they were tapped.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const weeks = weeksFrom(today, [...booked], EDIT_WEEKS);
  const line = freeLine(toldAt ? { booked_days: [...booked], updated_at: toldAt } : null, today);

  function mark(days: string[], on: boolean) {
    setProblem(undefined);
    const paint = (to: boolean) =>
      setBooked((now) => {
        const next = new Set(now);
        for (const d of days) if (to) next.add(d); else next.delete(d);
        return next;
      });
    const before = days.filter((d) => booked.has(d));
    paint(on);
    setSaving((n) => n + 1);
    queue.current = queue.current.then(async () => {
      const res = await saveDays(token, days, on).catch(() => null);
      setSaving((n) => n - 1);
      if (res?.ok) return setToldAt(new Date().toISOString());
      // Put it back the way it was, so the screen never shows something unsaved.
      setProblem(OFFLINE);
      setBooked((now) => {
        const next = new Set(now);
        for (const d of days) if (before.includes(d)) next.add(d); else next.delete(d);
        return next;
      });
    });
  }

  return (
    <>
      <p className="text-lg text-neutral-800">Tap the days you&apos;re booked. Everything else shows as free.</p>

      <div className="sticky top-0 z-10 -mx-4 mt-3 border-y border-green-200 bg-green-50 px-4 py-3" aria-live="polite">
        <p className="text-sm text-green-900">{line ? "Farmers see" : "Farmers don't see a calendar yet"}</p>
        <p className="text-lg font-bold text-green-950">{line?.headline ?? "Tap a day to start"}</p>
        <p className="text-sm text-green-900">{saving > 0 ? "Saving…" : problem ? "Not saved" : line ? "Saved ✓" : " "}</p>
      </div>
      <Problem>{problem}</Problem>

      <ol className="mt-4 space-y-4">
        {weeks.slice(0, all ? EDIT_WEEKS : FIRST_WEEKS).map((w, i) => {
          const left = w.days.filter((d) => !d.past);
          const full = left.length > 0 && left.every((d) => d.booked);
          return (
            <li key={w.monday} className="rounded-2xl border border-neutral-300 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-neutral-900">{i === 0 ? "This week" : i === 1 ? "Next week" : w.label}</h2>
                <button
                  type="button"
                  onClick={() => mark(left.map((d) => d.day), !full)}
                  aria-label={`${full ? "Free" : "Book"} the week of ${w.label}`}
                  className="min-h-11 rounded-lg border border-neutral-400 bg-white px-3 text-sm font-semibold text-neutral-900 active:bg-neutral-100"
                >
                  {full ? "Free this week up" : "Booked all week"}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-7 gap-1">
                {w.days.map((d, n) => (
                  <button
                    key={d.day}
                    type="button"
                    disabled={d.past}
                    aria-pressed={d.booked}
                    aria-label={`${longDay(d.day)}, ${d.past ? "gone" : d.booked ? "booked" : "free"}`}
                    onClick={() => mark([d.day], !d.booked)}
                    className={`flex min-h-14 flex-col items-center justify-center rounded-lg border-2 leading-tight ${
                      d.past
                        ? "border-transparent text-neutral-400"
                        : d.booked
                          ? "border-neutral-800 bg-neutral-800 text-white"
                          : "border-green-600 bg-white text-neutral-900"
                    }`}
                  >
                    <span className="text-xs">{LETTERS[n]}</span>
                    <span className="text-lg font-bold">{d.date}</span>
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex items-center gap-4 text-sm text-neutral-700">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-4 w-4 rounded bg-neutral-800" /> Booked
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-4 w-4 rounded border-2 border-green-600" /> Free
        </span>
      </p>

      <div className="mt-5 space-y-3">
        {!all && (
          <button type="button" className={quietClass} onClick={() => setAll(true)}>
            Show later weeks
          </button>
        )}
        <button type="button" className={quietClass} onClick={() => mark([], true)} disabled={saving > 0}>
          {toldAt ? "Nothing's changed, it's still right" : "I'm free every day shown"}
        </button>
        <Link href={`/services/listing/${slug}`} className={quietClass}>
          See my page
        </Link>
      </div>

      <section className="mt-8 rounded-2xl bg-neutral-100 p-4">
        <h2 className="text-lg font-bold text-neutral-900">Get back here in one tap</h2>
        <p className="mt-1 text-base text-neutral-700">
          This link opens your calendar with no sign-in. Keep it to yourself: anyone who has it can change your days.
        </p>
        <div className="mt-3 space-y-2">
          <a href={`sms:?&body=${encodeURIComponent(`My calendar on Outback Connections: ${url}`)}`} className={quietClass}>
            Text it to myself
          </a>
          <CopyText text={url} label="Copy the link" />
        </div>
        <p className="mt-3 text-sm text-neutral-700">
          If a month goes by without a tap, we tell farmers to ask you instead of guessing.
        </p>
      </section>
    </>
  );
}
