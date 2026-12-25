// components/detail/FencerCalendar.tsx — server component.
// "Next free: week of 12 January", then the next six weeks. Only what the
// contractor told us, and only while it's recent. Shows nothing when they've
// never said.
import { sydneyDate } from "@/lib/fencers";
import { freeLine, longDay, SHOW_WEEKS, weeksFrom, type WorkCalendar } from "@/lib/work-calendar";

export default function FencerCalendar({ calendar }: { calendar: WorkCalendar | null }) {
  const today = sydneyDate();
  const line = freeLine(calendar, today);
  if (!calendar || !line) return null;
  return (
    <section aria-label="When they're free" className="mt-4 rounded-2xl border border-neutral-300 bg-white p-4">
      <p className={`text-xl font-bold ${line.fresh ? "text-green-900" : "text-neutral-900"}`}>{line.headline}</p>
      <p className="mt-0.5 text-sm text-neutral-700">{line.detail}</p>
      {line.fresh && (
        <>
          <table className="mt-3 w-full table-fixed border-separate border-spacing-1 text-center">
            <thead>
              <tr className="text-xs text-neutral-600">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <th key={d} scope="col" className="font-medium">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeksFrom(today, calendar.booked_days, SHOW_WEEKS).map((w) => (
                <tr key={w.monday}>
                  {w.days.map((d) => (
                    <td
                      key={d.day}
                      className={`h-9 rounded-md text-sm ${
                        d.past ? "text-neutral-300" : d.booked ? "bg-neutral-200 text-neutral-500 line-through" : "bg-green-100 font-semibold text-green-950"
                      }`}
                    >
                      <span aria-hidden>{d.date}</span>
                      {!d.past && <span className="sr-only">{`${longDay(d.day)}: ${d.booked ? "booked" : "free"}`}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 flex gap-4 text-sm text-neutral-700">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="h-4 w-4 rounded bg-green-100 ring-1 ring-green-300" /> Free
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="h-4 w-4 rounded bg-neutral-200" /> Booked
            </span>
          </p>
        </>
      )}
    </section>
  );
}
