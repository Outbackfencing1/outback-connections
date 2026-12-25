"use client";
// components/AdOk.tsx — mounted once in the root layout.
// Someone who tapped one of our Google ads is asked, once, if we can tell
// Google when the ad leads to something. Nobody else ever sees it. "No thanks"
// is as easy as "That's fine", and either way the site works the same.
// Off until NEXT_PUBLIC_AD_RESULTS is "on".
import Link from "next/link";
import { useEffect, useState } from "react";
import { AD_COOKIE, type AdClick, adClickFrom, parseAdCookie } from "@/lib/ad-click";

function send(click: AdClick | null) {
  const body = new URLSearchParams(click ? { [click.param]: click.id } : { answer: "no" });
  fetch("/api/ad-click", { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => {});
}

function storedAnswer() {
  const pair = document.cookie.split("; ").find((c) => c.startsWith(`${AD_COOKIE}=`));
  return parseAdCookie(pair?.slice(AD_COOKIE.length + 1));
}

const button =
  "min-h-12 flex-1 rounded-xl border border-neutral-500 bg-white px-4 text-base font-semibold text-neutral-900 hover:border-green-700 sm:flex-none";

export default function AdOk() {
  const [click, setClick] = useState<AdClick | null>(null);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AD_RESULTS !== "on" || navigator.webdriver) return;
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") {
      if (storedAnswer()?.ok) send(null);
      return;
    }
    const found = adClickFrom(new URLSearchParams(window.location.search));
    if (!found) return;
    const before = storedAnswer();
    if (before) {
      // They said yes to an earlier ad: this one replaces it.
      if (before.ok) send(found);
      return;
    }
    // Let them see the page they tapped for first.
    const ask = window.setTimeout(() => setClick(found), 1500);
    return () => window.clearTimeout(ask);
  }, []);

  if (!click) return null;
  const answer = (ok: boolean) => {
    send(ok ? click : null);
    setClick(null);
  };
  return (
    <section aria-label="About the ad you tapped" className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-300 bg-white p-4 shadow-lg">
      <div className="mx-auto max-w-3xl sm:flex sm:items-center sm:gap-6">
        <p className="text-base text-neutral-900">
          You came from one of our Google ads. If you post a job, ask for a quote or add yourself, can we tell Google the ad
          worked? Never your name, your number or the job.{" "}
          <Link href="/cookies" className="underline">
            More
          </Link>
        </p>
        <div className="mt-3 flex shrink-0 gap-3 sm:mt-0">
          <button type="button" className={button} onClick={() => answer(false)}>
            No thanks
          </button>
          <button type="button" className={button} onClick={() => answer(true)}>
            That&apos;s fine
          </button>
        </div>
      </div>
    </section>
  );
}
