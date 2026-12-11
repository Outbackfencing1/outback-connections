import Link from "next/link";
import type { PublicGuideSponsor } from "@/lib/sponsorships";

export default function GuideSponsorUnit({
  sponsor,
}: {
  sponsor: PublicGuideSponsor | null;
}) {
  if (!sponsor) return null;

  return (
    <aside
      aria-label="Advertisement"
      className="mt-8 rounded-2xl border border-amber-300 bg-amber-50/70 p-5 shadow-sm print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 text-xs font-bold tracking-wide text-amber-950">
          Advertisement · {sponsor.vendor_name}
          {sponsor.is_house_ad ? " (Site Operator)" : ""}
        </span>
        <span className="text-xs font-medium text-amber-900">
          {sponsor.vendor_category_label}
        </span>
      </div>

      <h3 className="mt-3 text-lg font-bold text-neutral-900">{sponsor.headline}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-neutral-800">{sponsor.offer_copy}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <a
          href={sponsor.destination_url}
          target="_blank"
          rel="sponsored noopener noreferrer"
          className="inline-flex items-center rounded-lg bg-amber-900 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-950"
        >
          View vendor offer →
        </a>

        {sponsor.offer_code && (
          <span className="inline-flex items-center rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950">
            Code: <span className="ml-1 font-mono font-bold">{sponsor.offer_code}</span>
          </span>
        )}
      </div>

      <p className="mt-3 text-xs text-amber-950/90">
        {sponsor.terms_note ? `${sponsor.terms_note} · ` : ""}
        Offer ends {sponsor.ends_on}. Paid guide sponsorship helps keep Outback Connections free and
        never changes directory results, reviews, or verification.{" "}
        <Link href="/faq" className="underline">
          How funding works
        </Link>
        .
      </p>
    </aside>
  );
}
