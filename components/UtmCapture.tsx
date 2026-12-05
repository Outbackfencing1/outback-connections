"use client";
// components/UtmCapture.tsx — mounted once in the root layout.
// When a page is opened from a tagged link (an ad, a QR code on an order
// insert, a Facebook post), remember the three utm_ tags in THIS TAB's
// sessionStorage, so a farmer who lands on the home page and then taps
// "Post a fencing job" still carries the campaign into the form
// (components/posting/UtmFields.tsx). Nothing is sent anywhere by this
// component; the tags only leave the browser inside a form the person
// submits. sessionStorage is per tab and cleared when the tab closes.
// Skipped when the browser sends Global Privacy Control or Do Not Track.
//
// Reads window.location (not useSearchParams) so the root layout needs no
// Suspense boundary and static pages stay static.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { hasUtm, pickUtm, UTM_STORAGE_KEY } from "@/lib/utm";

export default function UtmCapture() {
  const pathname = usePathname();
  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return;
    const u = pickUtm(new URLSearchParams(window.location.search));
    if (!hasUtm(u)) return;
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(u));
    } catch {
      // storage disabled (private mode on old Safari): the URL still works
    }
  }, [pathname]);
  return null;
}
