// components/detail/ScrapedNotice.tsx — server component.
// Shows the honest disclosure for directory listings the business didn't post.
// Per AGENTS.md rule #2 & #3, discovered phone/email on those rows are kept private in listing_sources.raw_payload until the owner claims and
// confirms them. Public visitors can visit the business's public website, view
// the original source listing, or send an enquiry via the form below.
// Claiming, fixing and removing live in IsThisYou, at the foot of the page.
import { plainDate } from "@/lib/fencers";
import { prettyPlatform } from "@/lib/source-platforms";

export default function ScrapedNotice({
  title,
  sourcePlatform,
  sourceUrl,
  listingId = null,
  sourceUrlKind = null,
  websiteUrl = null,
  confirmedOn = null,
}: {
  title: string;
  sourcePlatform: string | null;
  sourceUrl: string | null;
  listingId?: string | null;
  /** "site" = the URL is the business's own page; "search" = a search on the
   *  named platform (we know where we saw it, not the exact page). */
  sourceUrlKind?: "site" | "search" | null;
  websiteUrl?: string | null;
  /** The day they answered a farmer's job from their own link. */
  confirmedOn?: string | null;
}) {
  const platform = prettyPlatform(sourcePlatform);
  const isSearchLink = sourceUrlKind === "search";
  const linkLabel = isSearchLink
    ? `Find the original listing${platform ? ` on ${platform}` : ""} →`
    : "View the original listing →";

  return (
    <div className="space-y-4">
      {websiteUrl && (
        <div className="rounded-2xl border border-green-300 bg-green-50/60 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-green-800">
                Public Business Website
              </p>
              <p className="mt-0.5 text-sm font-semibold text-neutral-900">
                {title}
              </p>
            </div>
            <a
              href={websiteUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 shadow-sm hover:border-green-700 hover:text-green-900"
            >
              🌐 Visit Website →
            </a>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
        <p>
          This wasn&apos;t posted by the business. We found <strong>{title}</strong>
          {platform ? <> listed on {platform}</> : null} and added it to the directory so people can find it.{" "}
          {confirmedOn ? (
            <>
              On {plainDate(confirmedOn)} they answered a farmer&apos;s job here. The kinds of fencing, travel
              and photos shown came from them.
            </>
          ) : (
            <>
              We haven&apos;t confirmed the details with them yet, so their phone and email aren&apos;t shown here.
            </>
          )}
        </p>
        <p className="mt-2">
          If you use the quote form, our team in Orange passes your request to <strong>{title}</strong> only,
          never to other businesses.
        </p>
        {sourceUrl && (
          <p className="mt-3">
            <a
              href={listingId ? `/listings/${listingId}/source` : sourceUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="font-medium underline"
            >
              {linkLabel}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
