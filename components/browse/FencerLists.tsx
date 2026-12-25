// components/browse/FencerLists.tsx — server components for the fencing page.
// Confirmed fencers (they answered a job here, or added themselves) as big
// cards. Everyone else as a plain list: name, town, how far. No phone numbers on
// the plain list: those came from public listings and stay private.
import Link from "next/link";
import { confirmedLine, jobsDoneLine, plainDate, ratingLine, skillLabel, sydneyDate, type FencerCard } from "@/lib/fencers";
import { freeLine } from "@/lib/work-calendar";
import { distanceLabel, townFor } from "@/lib/postcode-coords";
import { formatPhoneHref } from "@/lib/trust";
import { isFencingWork, workLabel } from "@/lib/work-types";

export type OtherFencer = {
  slug: string;
  title: string;
  suburb: string | null;
  postcode: string;
  state: string | null;
  distance_km: number | null;
};

export function FencerPhotos({ photos, name }: { photos: string[]; name: string }) {
  if (photos.length === 0) return null;
  const [main, ...rest] = photos;
  const small = rest.slice(0, 2);
  return (
    <div className="flex gap-1 bg-neutral-200">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={main}
        alt={`Work by ${name}`}
        className={`aspect-[3/2] min-w-0 object-cover ${small.length > 0 ? "w-2/3" : "w-full sm:aspect-[2/1]"}`}
      />
      {small.length > 0 && (
        <div className="flex w-1/3 flex-col gap-1">
          {small.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt=""
              loading="lazy"
              className="min-h-0 w-full flex-1 object-cover"
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** What they told us, and what farmers told us. Same on the card and their page. */
export function FencerFacts({ fencer, from }: { fencer: FencerCard; from?: string }) {
  const jobs = jobsDoneLine(fencer.jobs_done);
  const rating = ratingLine(fencer);
  const other = fencer.work_types.filter((w) => !isFencingWork(w));
  return (
    <>
      <p className="mt-2 text-sm font-semibold text-green-800">{confirmedLine(fencer)}</p>
      {jobs && <p className="mt-1 text-base font-bold text-neutral-900">{jobs}</p>}
      {rating && <p className="mt-1 text-base font-bold text-neutral-900">★ {rating}</p>}
      {fencer.phone_checked_on && <p className="mt-1 text-sm text-neutral-800">✓ Mobile checked, {plainDate(fencer.phone_checked_on)}</p>}
      {fencer.skills.length > 0 && (
        <ul aria-label="Kinds of fencing" className="mt-3 flex flex-wrap gap-2">
          {fencer.skills.map((s) => (
            <li key={s} className="rounded-full bg-green-50 px-3 py-1 text-sm text-green-950 ring-1 ring-green-200">
              {skillLabel(s)}
            </li>
          ))}
        </ul>
      )}
      {other.length > 0 && (
        <ul aria-label="Other work" className="mt-2 flex flex-wrap gap-2">
          {other.map((w) => (
            <li key={w} className="rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-900 ring-1 ring-neutral-300">
              {workLabel(w)}
            </li>
          ))}
        </ul>
      )}
      {fencer.about && <p className="mt-3 text-base text-neutral-900 [overflow-wrap:anywhere]">{fencer.about}</p>}
      {fencer.travel_km && (
        <p className="mt-3 text-base text-neutral-900">
          Travels up to <strong>{fencer.travel_km} km</strong>
          {from ? ` from ${from}` : ""}
        </p>
      )}
    </>
  );
}

export function ConfirmedFencerCard({ fencer, distanceKm }: { fencer: FencerCard; distanceKm: number | null }) {
  const href = `/services/listing/${fencer.slug}`;
  const town = fencer.suburb ?? townFor(fencer.base_postcode) ?? fencer.base_postcode;
  const away = distanceLabel(distanceKm);
  const tel = formatPhoneHref(fencer.public_phone);
  const free = freeLine(fencer.calendar, sydneyDate());
  return (
    <article className="overflow-hidden rounded-2xl border-2 border-green-700 bg-white shadow-sm">
      <FencerPhotos photos={fencer.photo_urls} name={fencer.title} />
      <div className="p-4 sm:p-5">
        {fencer.sample && (
          <p className="mb-2 inline-block rounded bg-neutral-900 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">
            Sample, not a real business
          </p>
        )}
        <h3 className="text-xl font-bold text-neutral-900 [overflow-wrap:anywhere]">
          <Link href={href} className="hover:text-green-800 hover:underline">
            {fencer.title}
          </Link>
        </h3>
        <p className="mt-0.5 text-base text-neutral-700">
          {town}
          {away ? `, ${away}` : ""}
        </p>
        {free?.fresh && <p className="mt-2 text-base font-bold text-green-900">{free.headline}</p>}
        <FencerFacts fencer={fencer} />
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {tel ? (
            <a
              href={`tel:${tel}`}
              className="flex min-h-12 items-center justify-center rounded-xl bg-green-700 px-6 py-3 text-lg font-bold text-white shadow-sm hover:bg-green-800 sm:flex-1"
            >
              Call {fencer.public_phone}
            </a>
          ) : (
            <Link
              href={`${href}#get-a-quote`}
              className="flex min-h-12 items-center justify-center rounded-xl bg-green-700 px-6 py-3 text-lg font-bold text-white shadow-sm hover:bg-green-800 sm:flex-1"
            >
              Ask for a quote
            </Link>
          )}
          <Link
            href={href}
            className="flex min-h-12 items-center justify-center rounded-xl border border-neutral-300 px-5 py-3 text-base font-semibold text-neutral-800 hover:border-green-700"
          >
            See more
          </Link>
        </div>
      </div>
    </article>
  );
}

export function OtherFencerList({ rows }: { rows: OtherFencer[] }) {
  return (
    <ul className="mt-3 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
      {rows.map((r) => {
        const where = r.suburb ?? townFor(r.postcode);
        const away = distanceLabel(r.distance_km);
        return (
          <li key={r.slug}>
            <Link
              href={`/services/listing/${r.slug}`}
              className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 hover:bg-neutral-50"
            >
              <span className="min-w-0">
                <span className="block text-base font-medium text-neutral-900 [overflow-wrap:anywhere]">{r.title}</span>
                <span className="block text-sm text-neutral-600">
                  {[where, where && away ? null : `${r.postcode}${r.state ? ` ${r.state}` : ""}`, away]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <span aria-hidden="true" className="shrink-0 text-neutral-400">
                ›
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function NobodyConfirmed({ place, allHref, elsewhere }: { place: string; allHref: string; elsewhere: number }) {
  return (
    <div className="rounded-2xl border border-green-200 bg-green-50 p-5 text-base text-neutral-900">
      {elsewhere > 0 ? (
        <p>
          None of the confirmed fencers travel as far as {place} yet.{" "}
          <Link href={allHref} className="font-semibold text-green-800 underline">
            {elsewhere === 1 ? "See the one we have" : `See all ${elsewhere}`}
          </Link>
          .
        </p>
      ) : (
        <p>
          Nobody around {place} is confirmed yet. When a fencer answers a farmer&apos;s job, or adds themselves,
          they show here first.
        </p>
      )}
    </div>
  );
}
