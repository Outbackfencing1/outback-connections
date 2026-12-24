import Link from "next/link";
import JsonLd from "@/components/seo/JsonLd";
import { faqPageJsonLd } from "@/lib/seo";

export const metadata = {
  alternates: { canonical: "/about" },
  title: "About — Outback Connections",
  description:
    "Who runs Outback Connections, what it is, what it isn't, and how it's funded. Plain English, no spin.",
};

const ABOUT_FAQS = [
  {
    question: "Where do the listings on Outback Connections come from?",
    answer:
      "Some entries were gathered from public contractor directories and business websites. Each one says where we found it and is marked not confirmed until the business answers a farmer's job here or claims it for free. Other listings are posted or claimed directly by their owners.",
  },
  {
    question: "Who runs Outback Connections?",
    answer:
      "Josh Crawford and the team at Outback Fencing & Steel Supplies Pty Ltd (ABN 76 674 671 820), 76 Astill Drive, Orange NSW 2800.",
  },
  {
    question: "Who sees enquiries sent through Outback Connections?",
    answer:
      "Phone, SMS, and email links show only where the owner has claimed the profile and added them, or a confirmed fencer chose to show their number, and go straight to that contractor. Quote forms on claimed listings go directly to that business. On listings the owner hasn't claimed, our team in Orange passes your quote request to that business only. If you post a fencing job, you text the fencers yourself, so they only get your number when you do.",
  },
  {
    question: "Why is Outback Connections free?",
    answer:
      "Everyone can post, browse and ask for quotes for free. Outback Connections is supported by Outback Fencing & Steel Supplies, and selected practical guides may carry clearly labelled advertisements. Payment never changes directory order, reviews, verification, or enquiry routing — zero lead fees and zero commissions.",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <JsonLd data={faqPageJsonLd(ABOUT_FAQS)} />
      <h1 className="text-3xl font-bold tracking-tight">About Outback Connections</h1>

      {/* Personal Introduction from Josh Crawford */}
      <div className="mt-6 rounded-2xl border border-green-200 bg-green-50/60 p-5">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-green-800 text-lg font-extrabold text-white shadow-sm">
            JC
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-green-900">
              A note from the operator
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-neutral-900">
              G&apos;day — I&apos;m Josh Crawford
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-neutral-800">
              My family and team run{" "}
              <strong>Outback Fencing &amp; Steel Supplies</strong> out of{" "}
              <strong>76 Astill Drive, Orange NSW</strong>. Every week we talk
              to graziers and property owners trying to find a genuine rural
              fencer who is available and willing to reply — and to contractors
              looking for steady local runs without paying $20–$30 per lead on
              city tradie apps.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-neutral-800">
              We built Outback Connections as a straightforward rural directory
              and work board. We disclose our relationship on every page so you
              always know who is behind the site.
            </p>
          </div>
        </div>
      </div>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-bold">Who sees your enquiries</h2>
        <p className="text-neutral-800">
          We keep enquiry routing transparent and private:
        </p>
        <ul className="list-disc space-y-2 pl-6 text-neutral-800">
          <li>
            <strong>Call, SMS &amp; Email buttons:</strong> Shown only where the
            owner has claimed the business and put those details on their
            profile. They go straight from your phone or computer to that
            business.
          </li>
          <li>
            <strong>Quote form on an Owner-Confirmed (Claimed) listing:</strong>{" "}
            Sent directly to that business by email, with a delivery reference
            logged so our team can flag failed deliveries or unanswered requests.
          </li>
          <li>
            <strong>Quote form on a listing the owner hasn&apos;t claimed:</strong> Read
            by our small team in Orange and forwarded to{" "}
            <strong>that specific business only</strong>. We never broadcast
            your quote request to rival contractors or sell your details as a
            lead.
          </li>
          <li>
            <strong>Fencing jobs:</strong> You see the best three fencers and text
            them from your own phone. They see the job and your number only when you
            press send.
          </li>
          <li>
            <strong>Private farm addresses:</strong> Public fencing requests and
            job posts only display your nearest town and 4-digit postcode. Keep
            exact property road numbers private until a contractor replies.
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-bold">Where the listings come from</h2>
        <p className="text-neutral-800">
          Some entries were compiled from public rural directories and the
          business&apos;s own website, and were not posted by the business. Each
          one states where we found it and is marked{" "}
          <strong>Not confirmed yet</strong> until the business answers a
          farmer&apos;s job here or claims it.
        </p>
        <p className="text-neutral-800">
          Is one of them yours? Its page ends with{" "}
          <strong>Listed from public information. Is this you?</strong> and three buttons:{" "}
          <strong>Claim this page</strong>, <strong>Fix a detail</strong> and{" "}
          <strong>Take it down</strong>. Or you can email{" "}
          <a
            href="mailto:help@outbackconnections.com.au?subject=Fix%20or%20remove%20my%20business%20listing"
            className="underline"
          >
            help@outbackconnections.com.au
          </a>{" "}
          any time and a real person in Orange will update or remove it
          immediately.
        </p>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-bold">
          How trust checks, vouches &amp; reviews work
        </h2>
        <ul className="list-disc space-y-2 pl-6 text-neutral-800">
          <li>
            <strong>Four separate verification checks:</strong> We separate{" "}
            <em>Owner confirmed</em>, <em>ABN details checked</em>,{" "}
            <em>Insurance self-declared</em>, and{" "}
            <em>Insurance document checked</em> (with dates and expiry). As{" "}
            <a
              href="https://www.scamwatch.gov.au/about-us/news-and-alerts/farm-businesses-warned-as-scams-targeting-agricultural-sector-grow"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Scamwatch warns
            </a>
            , a public ABN alone does not prove someone controls a business.
          </li>
          <li>
            <strong>Neighbour vouches vs completed-work reviews:</strong> A
            quick 1-click neighbour vouch is recorded as a community tag
            endorsement and never inflates 5-star ratings. Star ratings come
            strictly from written reviews describing actual completed work or
            dealings, in line with{" "}
            <a
              href="https://www.accc.gov.au/consumers/advertising-and-promotions/online-reviews-for-product-and-services"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              ACCC online review guidance
            </a>
            , and business owners can reply publicly.
          </li>
          <li>
            <strong>Believable availability:</strong> Profiles show{" "}
            <em>Taking bookings</em>, <em>Booked until [Month]</em>, or{" "}
            <em>Availability not recently confirmed</em> alongside the date the
            owner last updated it.
          </li>
          <li>
            <strong>No paid rankings or lead fees:</strong> Free for
            contractors, farmers, carriers, and rural workers. Supported by
            Outback Fencing &amp; Steel Supplies, and selected practical guides
            may carry a clearly labelled advertisement. Payment never affects who
            appears in directory results, reviews, verification, or enquiry
            routing.
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-bold">Start local, prove it works</h2>
        <p className="text-neutral-800">
          Rather than chasing a giant stale directory, our focus is helping
          landholders around Orange, Bathurst, Central West NSW, and regional
          Australia connect with responsive, owner-confirmed contractors.
        </p>
        <p className="text-neutral-800">
          Questions, ideas, or spot a problem? Email{" "}
          <a
            href="mailto:help@outbackconnections.com.au"
            className="underline"
          >
            help@outbackconnections.com.au
          </a>{" "}
          — our team in Orange reads every message.
        </p>
      </section>

      <section className="mt-12 rounded-xl border border-neutral-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Ready to post or claim your profile?</h2>
        <p className="mt-2 text-sm text-neutral-700">
          Takes a few minutes. Free forever.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/post"
            className="inline-block rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
          >
            Post a listing
          </Link>
          <Link
            href="/profiles"
            className="inline-block rounded-xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-800 shadow-sm hover:border-green-700"
          >
            Browse contractors &amp; profiles
          </Link>
        </div>
      </section>

      <div className="mt-10">
        <Link href="/" className="text-sm underline">
          ← Back to home
        </Link>
      </div>
    </div>
  );
}

