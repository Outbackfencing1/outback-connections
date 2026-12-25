// components/detail/ConfirmedDetails.tsx — server component.
// What a fencer told us from a farmer's job link or when they added themselves:
// kinds of work, travel, photos, and their number if they said to show it.
import { FencerFacts, FencerPhotos } from "@/components/browse/FencerLists";
import type { FencerCard } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";
import { formatPhoneHref } from "@/lib/trust";

export default function ConfirmedDetails({ fencer, quoteHref = "#get-a-quote" }: { fencer: FencerCard; quoteHref?: string }) {
  const tel = formatPhoneHref(fencer.public_phone);
  return (
    <section
      aria-label="Confirmed by the fencer"
      className="mt-4 overflow-hidden rounded-2xl border-2 border-green-700 bg-white shadow-sm"
    >
      <FencerPhotos photos={fencer.photo_urls} name={fencer.title} />
      <div className="p-4 sm:p-5">
        <FencerFacts fencer={fencer} from={townFor(fencer.base_postcode) ?? fencer.base_postcode} />
        <a
          href={tel ? `tel:${tel}` : quoteHref}
          className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-green-700 px-6 py-3 text-lg font-bold text-white shadow-sm hover:bg-green-800"
        >
          {tel ? `Call ${fencer.public_phone}` : "Ask for a quote"}
        </a>
      </div>
    </section>
  );
}
