"use client";
// components/posting/UtmFields.tsx
// Hidden utm_source / utm_medium / utm_campaign inputs for the job post and
// contractor sign-up forms. The server renders the tags from the page URL
// (so a QR scan with JavaScript off is still attributed); when the URL has
// none, the tags UtmCapture remembered for this tab are written into the
// inputs on mount. The server re-cleans whatever arrives (lib/utm.ts pickUtm).
import { useEffect, useRef } from "react";
import { hasUtm, parseStoredUtm, UTM_KEYS, UTM_STORAGE_KEY, type Utm } from "@/lib/utm";

export default function UtmFields({ initial }: { initial: Utm }) {
  const refs = useRef<Partial<Record<(typeof UTM_KEYS)[number], HTMLInputElement | null>>>({});
  const fromUrl = hasUtm(initial);
  useEffect(() => {
    if (fromUrl) return;
    try {
      const stored = parseStoredUtm(window.sessionStorage.getItem(UTM_STORAGE_KEY));
      if (!hasUtm(stored)) return;
      for (const k of UTM_KEYS) {
        const el = refs.current[k];
        if (el) el.value = stored[k] ?? "";
      }
    } catch {
      // storage unavailable: keep what the URL gave us
    }
  }, [fromUrl]);
  return (
    <>
      {UTM_KEYS.map((k) => (
        <input
          key={k}
          type="hidden"
          name={k}
          defaultValue={initial[k] ?? ""}
          ref={(el) => {
            refs.current[k] = el;
          }}
        />
      ))}
    </>
  );
}
