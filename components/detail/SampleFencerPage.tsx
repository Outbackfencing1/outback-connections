// components/detail/SampleFencerPage.tsx — draft previews only.
// Made-up fencers' pages, built from the same pieces as the real ones, so the
// layout can be checked before anyone real is on them. See
// lib/practice-mode.ts and lib/sample-fencers.ts.
import Link from "next/link";
import ConfirmedDetails from "@/components/detail/ConfirmedDetails";
import FencerCalendar from "@/components/detail/FencerCalendar";
import IsThisYou from "@/components/detail/IsThisYou";
import ListedBusiness from "@/components/detail/ListedBusiness";
import { quietLinkClass } from "@/lib/link-classes";
import { FENCING_CATEGORY, sydneyDate } from "@/lib/fencers";
import { PRACTICE_CALENDAR } from "@/lib/practice-mode";
import { listedSample, SAMPLE_OWNER, sampleBySlug, sampleCalendar } from "@/lib/sample-fencers";
import { buildUnclaimedListingCopy } from "@/lib/seo";

export default function SampleFencerPage({ slug }: { slug: string }) {
  const fencer = sampleBySlug(slug);
  const listed = listedSample(slug);
  const s = fencer ?? listed;
  if (!s) return null;
  const owner = slug === SAMPLE_OWNER;
  const jobHref = `/post/fencing-job?for=${slug}`;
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
      <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{s.title}</h1>
      {owner && (
        <p className="mt-2 inline-block rounded bg-green-100 px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-green-800">
          Claimed by the owner
        </p>
      )}
      {fencer && (
        <>
          <p className="mt-1 text-base text-neutral-700">
            {fencer.suburb}, {fencer.postcode} {fencer.state}
          </p>
          {owner && <FencerCalendar calendar={sampleCalendar(sydneyDate())} />}
          <ConfirmedDetails fencer={fencer} quoteHref={jobHref} />
          {owner && (
            <Link href={`/c/${PRACTICE_CALENDAR}`} className={`${quietLinkClass} mt-4`}>
              What the owner sees: the calendar
            </Link>
          )}
        </>
      )}
      {listed && (
        <ListedBusiness
          title={listed.title}
          about={buildUnclaimedListingCopy({
            businessName: listed.title,
            categoryName: "Fencing contractor",
            suburb: listed.suburb,
            postcode: listed.postcode,
            state: "NSW",
          })}
          number={listed.phone ? { phone: listed.phone, page_url: "https://example.com/" } : null}
          jobHref={jobHref}
          websiteUrl={listed.phone ? "https://example.com/" : null}
        />
      )}
      {!owner && <IsThisYou title={s.title} slug={slug} confirmed={!!fencer} />}
    </div>
  );
}
