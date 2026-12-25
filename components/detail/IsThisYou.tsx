// components/detail/IsThisYou.tsx — server component.
// The last thing on the page of a business that doesn't run it yet: where the
// page came from, take it over, or fix or remove it with no account. Kept small
// on purpose, because it's only for the owner. It must stay: a page the business
// didn't write has to say so (AGENTS.md rule 1).
import Link from "next/link";
import { prettyPlatform } from "@/lib/source-platforms";

const HELP = "help@outbackconnections.com.au";

export default function IsThisYou({
  title,
  slug = null,
  businessId = null,
  confirmed = false,
  sourcePlatform = null,
  sourceHref = null,
}: {
  title: string;
  /** The listing's slug, for the no-account form. */
  slug?: string | null;
  businessId?: string | null;
  /** They've answered a job here, so the page isn't only public information. */
  confirmed?: boolean;
  sourcePlatform?: string | null;
  sourceHref?: string | null;
}) {
  const platform = prettyPlatform(sourcePlatform);
  const ask = (subject: string) => `mailto:${HELP}?subject=${encodeURIComponent(`${subject}: ${title}`)}`;
  const link = "inline-flex min-h-11 items-center underline hover:text-green-800";
  return (
    <section aria-label="About this page" className="mt-10 border-t border-neutral-200 pt-4 text-sm text-neutral-600">
      {!confirmed && (
        <p>
          We made this page from public information
          {platform && sourceHref ? (
            <>
              {" "}
              (
              <a href={sourceHref} target="_blank" rel="nofollow noopener noreferrer" className="underline">
                {platform}
              </a>
              )
            </>
          ) : platform ? (
            ` (${platform})`
          ) : null}
          .
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-5">
        <Link href={businessId ? `/claim/${businessId}` : ask("Manage my page")} className={link}>
          Is this you? Manage this profile
        </Link>
        <Link href={slug ? `/fix/${slug}` : ask("Fix or remove my page")} className={link}>
          Fix or remove it
        </Link>
      </p>
    </section>
  );
}
