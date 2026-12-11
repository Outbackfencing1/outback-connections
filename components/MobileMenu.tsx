"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function MobileMenu({
  links,
  signedIn,
  signOutAction,
}: {
  links: { href: string; label: string }[];
  signedIn: boolean;
  signOutAction: () => Promise<void>;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
  }, [pathname]);

  function closeMenu() {
    if (detailsRef.current) {
      detailsRef.current.open = false;
    }
  }

  return (
    <details ref={detailsRef} className="relative">
      <summary
        aria-label="Open navigation menu"
        className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 shadow-sm hover:border-green-700 hover:text-green-900 [&::-webkit-details-marker]:hidden"
      >
        <span aria-hidden="true">☰</span> Menu
      </summary>

      <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-xl">
        <div className="flex flex-col gap-0.5">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={closeMenu}
              className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-800 hover:bg-green-50 hover:text-green-900"
            >
              {l.label}
            </Link>
          ))}
          <Link
            href="/post/job?direction=available_for_work"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50"
          >
            + List your skills
          </Link>
          <a
            href="/go/trade?to=store&from=header"
            target="_blank"
            rel="nofollow noopener noreferrer"
            onClick={closeMenu}
            className="rounded-lg px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50 hover:text-green-800"
          >
            Fencing supplies (Outback) ↗
          </a>
        </div>

        <div className="mt-2 border-t border-neutral-100 pt-2">
          {signedIn ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <Link
                href="/dashboard"
                onClick={closeMenu}
                className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-green-800 hover:bg-green-50"
              >
                Dashboard
              </Link>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
                >
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <Link
                href="/signin"
                onClick={closeMenu}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-center text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                onClick={closeMenu}
                className="rounded-lg bg-green-700 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-green-800"
              >
                Join free
              </Link>
            </div>
          )}
        </div>
      </div>
    </details>
  );
}
