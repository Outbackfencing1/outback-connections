// components/detail/ListedBusiness.tsx — server component.
// The top of a page we made from public information: who, where, and how to
// reach them. No badge and no warnings, and nothing we don't know. Where it
// came from, and how to take it over or off, is one quiet line at the foot
// (IsThisYou).
import type { ReactNode } from "react";
import { goLinkClass, quietLinkClass } from "@/lib/link-classes";
import { formatPhoneHref, isAustralianMobile } from "@/lib/trust";

export type ListedNumber = { phone: string; page_url: string };

export default function ListedBusiness({
  title,
  about,
  number,
  jobHref,
  websiteUrl,
  children,
}: {
  title: string;
  /** One sentence of what we know: buildUnclaimedListingCopy(). */
  about: string;
  /** Only a number from published_contacts: it's on their own website. */
  number: ListedNumber | null;
  /** The short job form with this fencer first, when a farmer can text them. */
  jobHref: string | null;
  websiteUrl: string | null;
  /** The quote form, for everyone a farmer can't text. */
  children?: ReactNode;
}) {
  const tel = formatPhoneHref(number?.phone);
  return (
    <>
      <p className="mt-3 text-lg text-neutral-800">{about}</p>
      <div className="mt-5 space-y-3">
        {tel && number && (
          <>
            <a href={`tel:${tel}`} className={goLinkClass}>
              Call {number.phone}
            </a>
            {isAustralianMobile(number.phone) && (
              <a
                href={`sms:${tel}?&body=${encodeURIComponent(`Hi ${title}, I found you on Outback Connections. Are you free to give me a quote?`)}`}
                className={quietLinkClass}
              >
                Text
              </a>
            )}
          </>
        )}
        {jobHref && (
          <a href={jobHref} className={tel ? quietLinkClass : goLinkClass}>
            Get a quote
          </a>
        )}
        {jobHref && !tel && (
          <p className="text-base text-neutral-700">Four quick answers, then you text them from your own phone. Free, no sign-in.</p>
        )}
        {websiteUrl && (
          <a href={websiteUrl} target="_blank" rel="nofollow noopener noreferrer" className={quietLinkClass}>
            See their website
          </a>
        )}
        {number && (
          <p className="text-sm text-neutral-700">
            Number from{" "}
            <a href={number.page_url} target="_blank" rel="nofollow noopener noreferrer" className="underline">
              their website
            </a>
            .
          </p>
        )}
      </div>
      {!jobHref && children && <div className="mt-5">{children}</div>}
    </>
  );
}
