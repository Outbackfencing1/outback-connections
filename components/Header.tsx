// components/Header.tsx — server component.
// Reads auth server-side so the nav can show "Sign in" or "Dashboard +
// Sign out" without needing client-side hydration.
// From 1024px it is one row of links. Below that it is still one row: the name,
// "Post a job", and a Menu that opens without JavaScript (components/MobileMenu.tsx).
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/dashboard/actions";
import MobileMenu from "@/components/MobileMenu";
import { postFencingJobHref } from "@/lib/job-form";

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
      <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6 lg:px-8 lg:py-2.5">
        <div className="flex items-center justify-between gap-3 max-[350px]:gap-2">
          <Link
            href="/"
            className="w-min shrink-0 py-1 text-base font-extrabold leading-[1.1] text-green-800 max-[350px]:text-sm max-[350px]:leading-[1.1] sm:w-auto sm:text-lg"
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

          {/* Phones and tablets (<1024px): one row */}
          <div className="flex shrink-0 items-center gap-2 max-[350px]:gap-1.5 lg:hidden">
            <Link
              href={postFencingJobHref()}
              className="flex min-h-11 items-center whitespace-nowrap rounded-lg bg-green-700 px-3 text-base font-semibold text-white max-[350px]:px-2 max-[350px]:text-sm"
            >
              Post a job
            </Link>
            <MobileMenu
              links={[
                { href: "/services/fencing-contractor", label: "Find a fencer" },
                { href: "/post/fencer", label: "Fencer? Add yourself" },
                ...links,
                { href: "/post", label: "Post a listing" },
                { href: "/post/job?direction=available_for_work", label: "List your skills" },
              ]}
              signedIn={signedIn}
              signOutAction={signOut}
            />
          </div>
        </div>
      </div>
    </header>
  );
}
