"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordDirectoryCheck } from "./actions";

export type ExpiringItem = {
  id: string;
  title: string;
  place: string;
  foundOn: string | null;
  expiryLine: string;
  listingHref: string;
  sourceUrl: string | null;
  sourceLabel: string;
  websiteUrl: string | null;
  phone: string | null;
  phoneHref: string | null;
};

const linkButton =
  "inline-flex min-h-11 items-center rounded-lg border border-neutral-300 bg-white px-3 text-sm font-semibold text-neutral-800 hover:border-green-700";

export default function ExpiringList({ items }: { items: ExpiringItem[] }) {
  const router = useRouter();
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Rows leave the list once saved, so count only the ones still on screen.
  const tickedIds = items.filter((i) => ticked.has(i.id)).map((i) => i.id);

  function toggle(id: string) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save(ids: string[], result: "trading" | "not_found") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await recordDirectoryCheck({ ids, result });
      setMsg({ ok: res.ok, text: res.message });
      setTicked((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
      router.refresh();
    } catch {
      setMsg({ ok: false, text: "Couldn't reach the site. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {items.length === 0 && (
        <p className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">
          Nothing to check here.
        </p>
      )}
      <ul className="mt-6 space-y-3">
        {items.map((item) => (
          <li key={item.id} className="rounded-xl border border-neutral-200 bg-white p-4">
            <h2 className="text-base font-semibold text-neutral-900 [overflow-wrap:anywhere]">
              <a href={item.listingHref} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {item.title}
              </a>
            </h2>
            <p className="mt-0.5 text-sm text-neutral-600">
              {item.place} · <span className="font-semibold text-amber-900">{item.expiryLine}</span>
            </p>
            {item.foundOn && <p className="mt-0.5 text-sm text-neutral-600">Found on {item.foundOn}</p>}

            <div className="mt-3 flex flex-wrap gap-2">
              {item.sourceUrl && (
                <a href={item.sourceUrl} target="_blank" rel="nofollow noopener noreferrer" className={linkButton}>
                  {item.sourceLabel}
                </a>
              )}
              {item.websiteUrl && item.websiteUrl !== item.sourceUrl && (
                <a href={item.websiteUrl} target="_blank" rel="nofollow noopener noreferrer" className={linkButton}>
                  Open website
                </a>
              )}
              {item.phoneHref && (
                <a href={`tel:${item.phoneHref}`} className={linkButton}>
                  Call {item.phone}
                </a>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-neutral-900">
                <input
                  type="checkbox"
                  checked={ticked.has(item.id)}
                  onChange={() => toggle(item.id)}
                  disabled={busy}
                  className="h-6 w-6 rounded border-neutral-400"
                />
                I checked today, still trading
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => save([item.id], "not_found")}
                className="min-h-11 rounded-lg px-3 text-sm font-medium text-neutral-700 underline disabled:opacity-50"
              >
                Couldn&apos;t confirm
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="sticky bottom-0 mt-4 border-t border-neutral-200 bg-white/95 py-3">
        {items.length > 0 && (
          <button
            type="button"
            disabled={busy || tickedIds.length === 0}
            onClick={() => save(tickedIds, "trading")}
            className="min-h-12 w-full rounded-xl bg-green-700 px-4 text-base font-bold text-white hover:bg-green-800 disabled:opacity-50 sm:w-auto"
          >
            {busy
              ? "Saving..."
              : tickedIds.length === 0
                ? "Tick the ones you checked"
                : `Keep ${tickedIds.length} ticked listing${tickedIds.length === 1 ? "" : "s"} up`}
          </button>
        )}
        <p
          role="status"
          className={`mt-2 text-sm [overflow-wrap:anywhere] ${msg && !msg.ok ? "text-red-700" : "text-green-900"}`}
        >
          {msg?.text ?? ""}
        </p>
      </div>
    </div>
  );
}
