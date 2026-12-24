import Link from "next/link";

export default function Footer() {
  return (
    <footer className="mt-16 border-t bg-white/60 backdrop-blur supports-[backdrop-filter]:bg-white/40 print:hidden">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {/* COI at top — visible on every page. */}
        <div className="border-l-4 border-amber-400 pl-4 text-sm text-neutral-700 space-y-1">
          <p>
            Outback Connections is run by{" "}
            <strong>Josh Crawford</strong> and the team at{" "}
            <strong>Outback Fencing &amp; Steel Supplies Pty Ltd</strong> (76 Astill Drive, Orange NSW).
            We disclose this upfront, on every page.
          </p>
          <p className="text-xs text-neutral-600">
            <strong>Who sees enquiries:</strong> Phone, SMS, and email buttons show only where the owner has claimed the profile and added them, or a confirmed fencer chose to show their number, and go straight to that business. Quote requests on claimed profiles go directly to that business; if the owner hasn&apos;t claimed the listing, our Orange team passes your request to that business only (never sold or broadcast to competitors).{" "}
            <Link href="/about" className="underline hover:text-neutral-900">
              How it works →
            </Link>
          </p>
        </div>

        {/* Single column on mobile with section dividers, 4 columns from md+. */}
        <div className="mt-8 grid gap-0 md:grid-cols-4 md:gap-8">
          <div className="border-t border-neutral-200 py-6 md:border-t-0 md:py-0">
            <h3 className="text-sm font-semibold text-neutral-900">
              Marketplace
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-neutral-700">
              <li><Link href="/" className="hover:text-neutral-900">Home</Link></li>
              <li><Link href="/services" className="hover:text-neutral-900">Services &amp; Contractors</Link></li>
              <li><Link href="/jobs" className="hover:text-neutral-900">Work &amp; Skills Board</Link></li>
              <li><Link href="/sale" className="hover:text-neutral-900">Livestock, Harvest &amp; Gear</Link></li>
              <li><Link href="/freight" className="hover:text-neutral-900">Freight &amp; Backloads</Link></li>
              <li><Link href="/profiles" className="hover:text-neutral-900">People &amp; Vendors</Link></li>
              <li><Link href="/guides/orange-fencing" className="hover:text-neutral-900">Orange Fencing Guide (Free)</Link></li>
              <li><Link href="/post/job?direction=available_for_work" className="hover:text-neutral-900">List your skills</Link></li>
              <li><Link href="/post" className="hover:text-neutral-900">Post a listing</Link></li>
              <li><Link href="/about" className="hover:text-neutral-900">About</Link></li>
              <li><Link href="/faq" className="hover:text-neutral-900">FAQ</Link></li>
            </ul>
          </div>

          <div className="border-t border-neutral-200 py-6 md:border-t-0 md:py-0">
            <h3 className="text-sm font-semibold text-neutral-900">
              Legal
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-neutral-700">
              <li><Link href="/privacy" className="hover:text-neutral-900">Privacy notice</Link></li>
              <li><Link href="/terms" className="hover:text-neutral-900">Terms of service</Link></li>
              <li><Link href="/acceptable-use" className="hover:text-neutral-900">Acceptable use</Link></li>
              <li><Link href="/cookies" className="hover:text-neutral-900">Cookies</Link></li>
              <li><Link href="/legal/concerns-notice" className="hover:text-neutral-900">Concerns notice</Link></li>
              <li><Link href="/legal/archive" className="hover:text-neutral-900">Versioned archive</Link></li>
              <li><Link href="/transparency" className="hover:text-neutral-900">Transparency</Link></li>
            </ul>
          </div>

          <div className="border-t border-neutral-200 py-6 md:border-t-0 md:py-0">
            <h3 className="text-sm font-semibold text-neutral-900">
              Who we are
            </h3>
            <address className="mt-3 text-sm not-italic text-neutral-700">
              Outback Fencing &amp; Steel Supplies Pty Ltd
              <br />
              ABN 76 674 671 820
              <br />
              76 Astill Drive, Orange NSW 2800
            </address>
          </div>

          <div className="border-t border-neutral-200 py-6 md:border-t-0 md:py-0">
            <h3 className="text-sm font-semibold text-neutral-900">
              Contact
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-neutral-700">
              <li>
                <a
                  href="mailto:help@outbackconnections.com.au"
                  className="inline-block py-1 hover:text-neutral-900"
                >
                  help@outbackconnections.com.au
                </a>
              </li>
              <li>
                <a
                  href="/go/trade?to=store&from=footer"
                  target="_blank"
                  rel="nofollow noopener noreferrer"
                  className="inline-block py-1 hover:text-neutral-900"
                >
                  Fencing supplies (outbackfencingsupplies.com.au) ↗
                </a>
              </li>
            </ul>
          </div>
        </div>

        <p className="mt-10 text-xs text-neutral-500">
          &copy; {new Date().getFullYear()} Outback Connections · rural
          Australia&apos;s free marketplace.
        </p>

        <p className="mt-4 text-xs leading-relaxed text-neutral-500">
          Outback Connections is a free public-facing marketplace operated
          by Outback Fencing &amp; Steel Supplies Pty Ltd (ABN 76 674 671
          820), 76 Astill Drive, Orange NSW 2800. Entries marked not
          confirmed were found online and were not posted by the business;
          other listings are posted by their owners and reflect their own
          claims. Outback
          Connections is not a broker, employment agency, freight
          forwarder, recruiter, or licensed advisor of any kind. Use of
          this platform is at your own risk; see our{" "}
          <Link href="/terms" className="underline">
            Terms
          </Link>{" "}
          for the detail.
        </p>
      </div>
    </footer>
  );
}
