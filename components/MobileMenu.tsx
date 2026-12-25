"use client";

// The phone menu. A plain <details>, so it opens without JavaScript; with it,
// the menu also closes when you pick something, tap away or press Escape.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const row =
  "flex min-h-12 items-center rounded-lg px-3 text-base font-medium text-neutral-900 hover:bg-green-50 hover:text-green-900";

export default function MobileMenu({
  links,
  signedIn,
  signOutAction,
}: {
  links: { href: string; label: string }[];
  signedIn: boolean;
  signOutAction: () => Promise<void>;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const close = () => {
      if (menu.current) menu.current.open = false;
    };
    const onPointer = (e: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.current?.open) return;
      close();
      menu.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  // Picking the page you're already on doesn't change the path, so close here too.
  const onPick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("a") && menu.current) menu.current.open = false;
  };

  return (
    <details ref={menu} className="relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-neutral-400 bg-white px-3 text-base font-semibold text-neutral-900 max-[350px]:px-2 max-[350px]:text-sm [&::-webkit-details-marker]:hidden">
        <svg aria-hidden="true" width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M1 1h14M1 6h14M1 11h14" />
        </svg>
        Menu
      </summary>
      <nav
        aria-label="Menu"
        onClick={onPick}
        className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-2 shadow-xl"
      >
        {links.map((l) => (
          <Link key={l.href} href={l.href} className={row}>
            {l.label}
          </Link>
        ))}
        <a href="/go/trade?to=store&from=header" target="_blank" rel="nofollow noopener noreferrer" className={row}>
          Fencing supplies (Outback)
        </a>
        <div className="mt-1 border-t border-neutral-200 pt-1">
          {signedIn ? (
            <>
              <Link href="/dashboard" className={row}>
                Dashboard
              </Link>
              <form action={signOutAction}>
                <button type="submit" className={`${row} w-full`}>
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/signin" className={row}>
                Sign in
              </Link>
              <Link href="/signup" className={row}>
                Join free
              </Link>
            </>
          )}
        </div>
      </nav>
    </details>
  );
}
