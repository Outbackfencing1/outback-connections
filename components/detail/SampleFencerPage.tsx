// components/detail/SampleFencerPage.tsx — draft previews only.
// A made-up fencer's page, so the layout can be checked before anyone real has
// been confirmed. See lib/practice-mode.ts and lib/sample-fencers.ts.
import Link from "next/link";
import ConfirmedDetails from "@/components/detail/ConfirmedDetails";
import IsThisYou from "@/components/detail/IsThisYou";
import ScrapedNotice from "@/components/detail/ScrapedNotice";
import { FENCING_CATEGORY, type FencerCard } from "@/lib/fencers";

export default function SampleFencerPage({ fencer }: { fencer: FencerCard }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <p className="text-sm">
        <Link href={`/services/${FENCING_CATEGORY}`} className="text-neutral-600 underline">
          ← Fencing contractors
        </Link>
      </p>
      <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-sm font-semibold text-white">
        Sample page for the draft. This isn&apos;t a real business and the number rings nobody.
      </p>
      <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{fencer.title}</h1>
      <p className="mt-1 text-base text-neutral-700">
        {fencer.suburb}, {fencer.postcode} {fencer.state}
      </p>
      <ConfirmedDetails fencer={fencer} />
      {fencer.confirmed_how === "job_reply" && (
        <>
          <section id="get-a-quote" className="mt-6">
            <ScrapedNotice
              title={fencer.title}
              sourcePlatform={null}
              sourceUrl={null}
              confirmedOn={fencer.confirmed_on}
            />
          </section>
          <IsThisYou title={fencer.title} confirmed />
        </>
      )}
    </div>
  );
}
