"use client";

import { useActionState } from "react";
import { subscribeSearchAlert, type SearchAlertState } from "@/app/alerts/actions";

type Props = {
  vertical: "job" | "sale" | "freight" | "service";
  signal: string;
  signalLabel: string;
  postcode?: string;
};

const initial: SearchAlertState = {};

export default function SearchAlertBox({
  vertical,
  signal,
  signalLabel,
  postcode = "",
}: Props) {
  const [state, formAction, pending] = useActionState(subscribeSearchAlert, initial);

  if (state.ok) {
    return (
      <div className="mt-4 rounded-xl border border-green-300 bg-green-50 p-3.5 text-xs font-semibold text-green-950">
        ✓ Alert saved! We&apos;ll email you as soon as a new listing matching{" "}
        <span className="underline">{signalLabel}</span>
        {postcode ? ` near ${postcode}` : ""} is posted.
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50/60 p-3.5 text-xs"
    >
      <input type="hidden" name="vertical" value={vertical} />
      <input type="hidden" name="signal" value={signal || "all"} />

      <div className="min-w-[220px] flex-1">
        <p className="font-semibold text-neutral-900">
          🔔 Get emailed when new <span className="text-green-900">{signalLabel}</span> listings go up
        </p>
        <p className="mt-0.5 text-neutral-600">
          One email per matching listing, nothing else. Every alert email has a link to stop it.
        </p>
        {state.error && (
          <p className="mt-1 font-semibold text-red-700">{state.error}</p>
        )}
      </div>

      <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
        <label className="flex w-full flex-col gap-1 font-medium text-neutral-800 sm:w-56">
          Your email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-normal text-neutral-900"
          />
        </label>
        <label className="flex w-32 flex-col gap-1 font-medium text-neutral-800">
          Postcode (optional)
          <input
            type="text"
            name="postcode"
            inputMode="numeric"
            autoComplete="postal-code"
            pattern="[0-9]{4}"
            maxLength={4}
            defaultValue={postcode}
            placeholder="2850"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-normal text-neutral-900"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
        >
          {pending ? "Saving..." : "Alert me"}
        </button>
      </div>
    </form>
  );
}
