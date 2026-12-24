// components/Header.tsx — server component.
// Single-row desktop nav (>=1024px) with zero horizontal overflow, and a
// compact single-row mobile header with a progressive <details> menu drawer
// so mobile screens aren't eaten by a 4-row sticky link wall.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/dashboard/actions";
import MobileMenu from "./MobileMenu";

const primaryLinks: { href: string; label: string }[] = [
  { href: "/services", label: "Services" },
  { href: "/jobs", label: "Work & Skills" },
  { href: "/sale", label: "Livestock & Harvest" },
  { href: "/freight", label: "Freight" },
  { href: "/profiles", label: "People & Vendors" },
];

export default async function Header() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  const signedIn = !!data.user;
  const links = primaryLinks;

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 print:hidden">
      <div className="mx-auto max-w-6xl px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="shrink-0 text-base font-extrabold leading-tight text-green-800 sm:text-lg"
          >
            Outback Connections
          </Link>

          {/* Desktop nav (>=1024px): clean single row, fits without horizontal overflow */}
          <nav className="hidden items-center gap-1.5 lg:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium text-neutral-800 hover:bg-green-50 hover:text-green-900"
              >
                {l.label}
              </Link>
            ))}
            <a
              href="/go/trade?to=store&from=header"
              target="_blank"
              rel="nofollow noopener noreferrer"
              title="Operator store: Outback Fencing & Steel Supplies (Orange NSW)"
              className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-neutral-600 hover:text-green-800"
            >
              Fencing supplies ↗
            </a>
            <Link
              href="/post"
              className="whitespace-nowrap rounded-lg bg-green-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
            >
              + Post free
            </Link>
            {signedIn ? (
              <>
                <Link
                  href="/dashboard"
                  className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium text-neutral-800 hover:text-green-800"
                >
                  Dashboard
                </Link>
                <form action={signOut}>
                  <button
                    type="submit"
                    className="whitespace-nowrap rounded-lg px-2 py-1.5 text-sm font-medium text-neutral-700 hover:text-green-800"
                  >
                    Sign out
                  </button>
                </form>
              </>
            ) : (
              <Link
                href="/signin"
                className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-semibold text-neutral-800 hover:text-green-800"
              >
                Sign in
              </Link>
            )}
          </nav>

          {/* Mobile & tablet compact single-row bar (<1024px): ~54px tall */}
          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href="/services/fencing-contractor"
              className="hidden rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-green-700 sm:inline-flex"
            >
              Find fencers
            </Link>
            <Link
              href="/post"
              className="inline-flex items-center rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-green-800"
            >
              + Post
            </Link>
            <MobileMenu links={links} signedIn={signedIn} signOutAction={signOut} />
          </div>
        </div>
      </div>
    </header>
  );
}
