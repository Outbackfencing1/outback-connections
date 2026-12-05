// components/PostedAt.tsx — server component.
// "Posted 3 days ago" on cards; detail pages add the date in brackets.
// The exact date is always in the hover text and the <time> element.
import { absoluteDate, postedTitle, relativeTime } from "@/lib/format";

export default function PostedAt({
  date,
  dataSource,
  withDate = false,
}: {
  date: string;
  dataSource?: string | null;
  /** Show "(2 Dec 2026)" after the relative time, for detail pages. */
  withDate?: boolean;
}) {
  return (
    <time dateTime={date} title={postedTitle(date, dataSource)}>
      Posted {relativeTime(date)}
      {withDate ? ` (${absoluteDate(date)})` : ""}
    </time>
  );
}
