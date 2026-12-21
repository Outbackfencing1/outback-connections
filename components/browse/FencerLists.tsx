// components/browse/FencerLists.tsx — server components for the fencing page.
// Confirmed fencers (our staff rang them) as big cards with a call button.
// Everyone else as a plain list: name, town, how far. No phone numbers on the
// plain list: those were found online and stay private until the owner says so.
import Link from "next/link";
import {
  availabilityLine,
  plainDate,
  skillLabel,
  type FencerCard,
} from "@/lib/fencers";
import { distanceLabel, townFor } from "@/lib/postcode-coords";
import { formatPhoneHref } from "@/lib/trust";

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
        alt={`Fencing work by ${name}`}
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

export function ConfirmedFencerCard({
  fencer,
  distanceKm,
  today,
}: {
  fencer: FencerCard;
  distanceKm: number | null;
  today: string;
}) {
  const href = `/services/listing/${fencer.slug}`;
  const town = fencer.suburb ?? townFor(fencer.base_postcode) ?? fencer.base_postcode;
  const away = distanceLabel(distanceKm);
  const available = availabilityLine(fencer, today);
  const tel = formatPhoneHref(fencer.public_phone);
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
        <p className="mt-2 text-sm font-semibold text-green-800">
          ✓ Confirmed by phone, {plainDate(fencer.confirmed_on)}
        </p>
        <ul aria-label="Kinds of fencing" className="mt-3 flex flex-wrap gap-2">
          {fencer.skills.map((s) => (
            <li key={s} className="rounded-full bg-green-50 px-3 py-1 text-sm text-green-950 ring-1 ring-green-200">
              {skillLabel(s)}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-base text-neutral-900">
          Travels up to <strong>{fencer.travel_km} km</strong>
        </p>
        <p className={`text-base ${available.ok ? "text-neutral-900" : "font-semibold text-amber-900"}`}>
          {available.text}
        </p>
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
          None of the fencers we&apos;ve rung travel as far as {place} yet.{" "}
          <Link href={allHref} className="font-semibold text-green-800 underline">
            See the {elsewhere} we&apos;ve confirmed
          </Link>
          .
        </p>
      ) : (
        <p>
          Nobody around {place} is confirmed yet. Once we&apos;ve rung a fencer and they&apos;ve told us what
          they do and how far they travel, they show here first.
        </p>
      )}
    </div>
  );
}
