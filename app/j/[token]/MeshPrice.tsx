"use client";

import { useState, useTransition } from "react";
import { clearsError, goClass, inputClass, Label, OFFLINE, Problem, quietClass } from "@/components/fencing/bits";
import { askForPrice } from "./actions";

export default function MeshPrice({ token, metres, asked }: { token: string; metres: number | null; asked: boolean }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(asked);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    start(async () => {
      const res = await askForPrice(fd).catch(() => null);
      if (!res) setErrors({ _: OFFLINE });
      else if (res.ok) setSent(true);
      else setErrors(res.errors);
    });
  }

  return (
    <section aria-labelledby="mesh-price" className="mt-6 rounded-2xl border border-neutral-300 bg-neutral-50 p-4">
      <h2 id="mesh-price" className="text-lg font-bold text-neutral-900">
        Need the materials too?
      </h2>
      <p className="mt-1 text-base text-neutral-800">
        Daryl at Outback Fencing &amp; Steel Supplies in Orange can price them. They run this site.
      </p>
      {sent ? (
        <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-base font-semibold text-green-950">
          Sent to Daryl, who&apos;ll ring or text you with a price.
        </p>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className={`${quietClass} mt-3`}>
          Get the mesh and pickets priced
        </button>
      ) : (
        <form onSubmit={submit} onChange={clearsError(errors, setErrors)} noValidate className="mt-4 space-y-4">
          <input type="hidden" name="token" value={token} />
          <div>
            <Label htmlFor="mesh-metres">Metres of fence</Label>
            <input id="mesh-metres" name="metres" inputMode="decimal" maxLength={20} defaultValue={metres ?? ""} aria-describedby="mesh-metres-problem" className={`${inputClass} max-w-[10rem]`} />
            <Problem id="mesh-metres-problem">{errors.metres}</Problem>
          </div>
          <div>
            <Label htmlFor="mesh-name">Your name</Label>
            <input id="mesh-name" name="name" autoComplete="name" maxLength={80} aria-describedby="mesh-name-problem" className={inputClass} />
            <Problem id="mesh-name-problem">{errors.name}</Problem>
          </div>
          <div>
            <Label htmlFor="mesh-mobile">Your mobile</Label>
            <input id="mesh-mobile" name="mobile" type="tel" autoComplete="tel" maxLength={20} aria-describedby="mesh-mobile-problem" className={inputClass} />
            <Problem id="mesh-mobile-problem">{errors.mobile}</Problem>
          </div>
          <div>
            <label className="flex cursor-pointer items-start gap-3 text-base text-neutral-900">
              <input type="checkbox" name="consent" value="yes" className="mt-0.5 h-6 w-6 shrink-0 accent-green-700" />
              <span>Send my name, number and job to Daryl for a price.</span>
            </label>
            <Problem>{errors.consent}</Problem>
          </div>
          <Problem>{errors._}</Problem>
          <button type="submit" disabled={busy} className={goClass}>
            {busy ? "Sending…" : "Send to Daryl"}
          </button>
        </form>
      )}
    </section>
  );
}
