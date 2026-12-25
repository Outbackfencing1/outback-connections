// components/detail/RatingList.tsx — server component.
// What farmers said after a job here. Each came from the private page of a job
// this person answered, and we've read it. No names.
import { plainDate } from "@/lib/fencers";
import type { ShownRating } from "@/lib/job-ratings";

export default function RatingList({ ratings }: { ratings: ShownRating[] }) {
  if (ratings.length === 0) return null;
  return (
    <section aria-labelledby="ratings" className="mt-6">
      <h2 id="ratings" className="text-lg font-bold text-neutral-900">
        What farmers said
      </h2>
      <ul className="mt-2 divide-y divide-neutral-200 rounded-2xl border border-neutral-300 bg-white px-4">
        {ratings.map((r, i) => (
          <li key={i} className="py-3">
            <p className="text-lg text-neutral-900">
              <span aria-hidden="true">{"★".repeat(r.stars)}</span>
              <span className="sr-only">{r.stars} out of 5</span>
            </p>
            {r.words && <p className="text-base text-neutral-900 [overflow-wrap:anywhere]">{r.words}</p>}
            <p className="text-sm text-neutral-700">
              {r.signed}, {plainDate(r.rated_on)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
