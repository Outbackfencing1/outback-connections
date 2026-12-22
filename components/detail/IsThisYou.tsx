// components/detail/IsThisYou.tsx — server component.
// The last thing on the page of a business that doesn't run it yet: take it
// over, fix it or take it down. It lives here, not on the cards, so farmers aren't asked a question
// that is only for the owner.
import Link from "next/link";

const HELP = "help@outbackconnections.com.au";

function mail(subject: string, body: string): string {
  return `mailto:${HELP}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function IsThisYou({
  title,
  businessId = null,
  signedIn = false,
  confirmed = false,
}: {
  title: string;
  businessId?: string | null;
  signedIn?: boolean;
  /** They've answered a job here, so the page isn't only public information. */
  confirmed?: boolean;
}) {
  const claimPath = businessId ? `/claim/${businessId}` : null;
  const claimHref = claimPath
    ? signedIn
      ? claimPath
      : `/signin?next=${encodeURIComponent(claimPath)}`
    : mail(
        `Claim listing: ${title}`,
        `I'd like to claim this listing: ${title}.\n\nMy name:\nMy role at the business:\nBest contact number:\n`
      );
  const quiet =
    "inline-flex min-h-11 items-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 hover:border-green-700";
  return (
    <section aria-labelledby="is-this-you" className="mt-10 border-t border-neutral-200 pt-6">
      <h2 id="is-this-you" className="text-lg font-bold text-neutral-900">
        {confirmed ? "Is this you?" : "Listed from public information. Is this you?"}
      </h2>
      <p className="mt-1 text-sm text-neutral-700">
        It&apos;s free to take over this page, fix a detail, or have it taken down.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {claimPath ? (
          <Link href={claimHref} className={quiet}>
            Claim this page
          </Link>
        ) : (
          <a href={claimHref} className={quiet}>
            Claim this page
          </a>
        )}
        <a
          href={mail(
            `Report incorrect details: ${title}`,
            `Listing: ${title}\n\nWhat needs correcting (phone, town, service area, or what you do):\n`
          )}
          className={quiet}
        >
          Fix a detail
        </a>
        <a
          href={mail(
            `Remove my listing: ${title}`,
            `Listing: ${title}\n\nPlease remove this listing from Outback Connections.\nMy name and role at the business:\nBest contact number:\n`
          )}
          className={quiet}
        >
          Take it down
        </a>
      </div>
      <p className="mt-3 text-sm text-neutral-600">
        Anything else? Email{" "}
        <a href={`mailto:${HELP}`} className="underline">
          {HELP}
        </a>{" "}
        or{" "}
        <Link href="/report" className="underline">
          use the report form
        </Link>
        .
      </p>
    </section>
  );
}
