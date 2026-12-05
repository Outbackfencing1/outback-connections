"use client";
// components/posting/TurnstileWidget.tsx
// Cloudflare Turnstile, rendered inside a form so its token arrives as the
// hidden "cf-turnstile-response" field (lib/turnstile.ts checks it on the
// server). "interaction-only": real people normally see nothing; a check box
// appears only when Cloudflare isn't sure. Renders nothing when no site key
// is configured. Tokens expire after 5 minutes; refresh-expired "auto" gets a
// fresh one while a farmer is still typing.
import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    __ocTurnstileLoading?: Promise<void>;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (window.__ocTurnstileLoading) return window.__ocTurnstileLoading;
  window.__ocTurnstileLoading = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile script failed"));
    document.head.appendChild(s);
  });
  return window.__ocTurnstileLoading;
}

export default function TurnstileWidget({ siteKey, action }: { siteKey: string | null; action: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let id: string | null = null;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        id = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          action,
          appearance: "interaction-only",
          "refresh-expired": "auto",
          "response-field-name": "cf-turnstile-response",
        });
      })
      .catch(() => {
        // Script blocked or offline: the server lets the post through only if
        // Cloudflare itself is unreachable; otherwise the farmer sees an error
        // asking them to try again.
      });
    return () => {
      cancelled = true;
      if (id && window.turnstile) {
        try {
          window.turnstile.remove(id);
        } catch {
          /* already gone */
        }
      }
    };
  }, [siteKey, action]);
  if (!siteKey) return null;
  return <div ref={ref} className="min-h-0" />;
}
