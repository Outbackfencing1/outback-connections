import Link from "next/link";
import FenceBriefWorksheet from "@/components/guides/FenceBriefWorksheet";

export const metadata = {
  title: "Before the fencer arrives (Orange NSW guide) — Outback Connections",
  description:
    "Free paddock fencing brief and printable A4 worksheet for Orange & Central West NSW landholders preparing a contractor quote request.",
  alternates: { canonical: "/guides/orange-fencing" },
};

export default function OrangeFencingGuidePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 print:max-w-none print:py-0">
      <div className="print:hidden">
        <p className="text-sm">
          <Link
            href="/services/fencing-contractor/orange-nsw"
            className="text-neutral-600 underline hover:text-green-800"
          >
            ← Orange fencing contractors
          </Link>
        </p>

        <div className="mt-3">
          <span className="inline-block rounded-full border border-green-300 bg-green-50 px-3 py-0.5 text-xs font-semibold text-green-900">
            Free Guide · Orange &amp; Central West NSW
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Prepare your fence brief before asking for quotes
          </h1>
          <p className="mt-2 text-sm text-neutral-700">
            Use this on your phone in the paddock or print the A4 sheet. Copy your summary in one tap
            and paste it straight into any{" "}
            <Link href="/services/fencing-contractor/orange-nsw" className="font-medium underline">
              Orange fencing contractor
            </Link>{" "}
            quote form — no account needed.
          </p>
        </div>
      </div>

      <div className="mt-6 print:mt-0">
        <FenceBriefWorksheet />
      </div>

      <div className="mt-8 rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-600 print:hidden">
        <p>
          <strong>Free &amp; independent directory:</strong> Anyone can use this guide, browse Orange
          contractors, and ask for quotes without submitting details to an advertiser. Directory order
          is never paid or sponsored.{" "}
          <Link href="/about" className="underline">
            About Outback Connections
          </Link>{" "}
          ·{" "}
          <Link href="/faq" className="underline">
            FAQ
          </Link>
        </p>
      </div>
    </div>
  );
}
