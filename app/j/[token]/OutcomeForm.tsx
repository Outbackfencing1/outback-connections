"use client";

import { useState, useTransition } from "react";
import { JOB_OUTCOMES, JOB_OUTCOME_LABELS } from "@/lib/fencing-job-intake";
import { saveOutcome } from "./actions";

const input = "mt-1 block min-h-14 w-full max-w-xs rounded-xl border border-neutral-400 bg-white px-4 text-xl";

export default function OutcomeForm({
  token,
  before,
}: {
  token: string;
  before: { outcome: string | null; metres: number | null; cost: number | null };
}) {
  const [outcome, setOutcome] = useState(before.outcome ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    start(async () => {
      const res = await saveOutcome(fd).catch(() => null);
      if (!res) setErrors({ _: "That didn't go through. Check your signal and try again." });
      else if (res.ok) setSaved(true);
      else setErrors(res.errors);
    });
  }

  if (saved) {
    return (
      <p role="status" className="mt-5 rounded-2xl border-2 border-green-700 bg-green-50 p-5 text-lg font-semibold text-neutral-900">
        Thanks, that&apos;s saved. We won&apos;t text you about this job again.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5 space-y-5">
      <input type="hidden" name="token" value={token} />
      <fieldset>
        <legend className="sr-only">Did it get done?</legend>
        <div className="grid gap-2">
          {JOB_OUTCOMES.map((o) => (
            <label key={o} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-neutral-300 bg-white px-4 text-lg has-[:checked]:border-green-700 has-[:checked]:bg-green-50">
              <input type="radio" name="outcome" value={o} checked={outcome === o} onChange={() => setOutcome(o)} className="h-5 w-5 shrink-0 accent-green-700" />
              {JOB_OUTCOME_LABELS[o]}
            </label>
          ))}
        </div>
        {errors.outcome && <p role="alert" className="mt-2 text-base font-semibold text-red-800">{errors.outcome}</p>}
      </fieldset>
      {outcome === "done" && (
        <>
          <label className="block text-lg font-bold">
            How many metres of fence?
            <input name="metres" inputMode="text" maxLength={30} placeholder="800" defaultValue={before.metres ?? ""} className={input} />
            {errors.metres && <span role="alert" className="mt-2 block text-base font-semibold text-red-800">{errors.metres}</span>}
          </label>
          <label className="block text-lg font-bold">
            What did it cost all up?
            <input name="cost" inputMode="text" maxLength={30} placeholder="$12,500" defaultValue={before.cost ?? ""} className={input} />
            {errors.cost && <span role="alert" className="mt-2 block text-base font-semibold text-red-800">{errors.cost}</span>}
          </label>
          <p className="text-base text-neutral-700">Rough numbers are fine. Leave one out if you&apos;d rather not say. Only our team sees them.</p>
        </>
      )}
      {errors._ && <p role="alert" className="text-base font-semibold text-red-800">{errors._}</p>}
      <button type="submit" disabled={busy} className="min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white hover:bg-green-800 disabled:bg-neutral-400">
        {busy ? "Saving…" : "Send"}
      </button>
    </form>
  );
}
