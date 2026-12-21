// components/detail/ConfirmedDetails.tsx — server component.
// What a fencer told us when we rang: kinds of work, travel, availability, and
// their number if they said we could show it.
import { FencerPhotos } from "@/components/browse/FencerLists";
import { availabilityLine, plainDate, skillLabel, sydneyDate, type FencerCard } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";
import { formatPhoneHref } from "@/lib/trust";

export default function ConfirmedDetails({ fencer }: { fencer: FencerCard }) {
  const tel = formatPhoneHref(fencer.public_phone);
  const available = availabilityLine(fencer, sydneyDate());
  return (
    <section
      aria-label="Confirmed by phone"
      className="mt-4 overflow-hidden rounded-2xl border-2 border-green-700 bg-white shadow-sm"
    >
      <FencerPhotos photos={fencer.photo_urls} name={fencer.title} />
      <div className="p-4 sm:p-5">
        <p className="text-sm font-semibold text-green-800">✓ Confirmed by phone, {plainDate(fencer.confirmed_on)}</p>
        <ul aria-label="Kinds of fencing" className="mt-3 flex flex-wrap gap-2">
          {fencer.skills.map((s) => (
            <li key={s} className="rounded-full bg-green-50 px-3 py-1 text-sm text-green-950 ring-1 ring-green-200">
              {skillLabel(s)}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-base text-neutral-900">
          Travels up to <strong>{fencer.travel_km} km</strong> from {townFor(fencer.base_postcode) ?? fencer.base_postcode}
        </p>
        <p className={`text-base ${available.ok ? "text-neutral-900" : "font-semibold text-amber-900"}`}>
          {available.text}
        </p>
        <a
          href={tel ? `tel:${tel}` : "#get-a-quote"}
          className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-green-700 px-6 py-3 text-lg font-bold text-white shadow-sm hover:bg-green-800"
        >
          {tel ? `Call ${fencer.public_phone}` : "Ask for a quote"}
        </a>
      </div>
    </section>
  );
}
