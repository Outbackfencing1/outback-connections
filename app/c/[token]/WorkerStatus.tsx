"use client";

// Straight after adding yourself: you're in, keep this page. When texts are
// switched on, a code to their mobile puts them up on the spot.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { goClass, inputClass, Label, OFFLINE, Problem } from "@/components/fencing/bits";
import { enterCode, textMeACode, type Saved } from "./actions";

export default function WorkerStatus({ live, isNew, canCheck, token }: { live: boolean; isNew: boolean; canCheck: boolean; token: string }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, start] = useTransition();
  if (live && !isNew) return null;

  function run(action: () => Promise<Saved>, then: () => void) {
    setProblem("");
    start(async () => {
      const res = await action().catch(() => null);
      if (!res) setProblem(OFFLINE);
      else if (res.ok) then();
      else setProblem(res.errors._);
    });
  }

  return (
    <section className="mb-6 rounded-2xl border-2 border-green-700 bg-green-50 p-4">
      <h2 className="text-xl font-bold text-neutral-900">{live ? "You're on the site." : "Thanks, you're in."}</h2>
      <p className="mt-1 text-base text-neutral-900">
        {live
          ? "Farmers near you can see you now."
          : canCheck
            ? "Check your mobile and you're on the site straight away."
            : "We'll have a quick look, then farmers near you can see you."}{" "}
        This page is yours. Save the link to change your days, skills or photos.
      </p>
      {canCheck && !live && !sent && (
        <button type="button" disabled={busy} onClick={() => run(() => textMeACode(token), () => setSent(true))} className={`${goClass} mt-3`}>
          {busy ? "Sending…" : "Text me a code"}
        </button>
      )}
      {canCheck && !live && sent && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => enterCode(token, code), () => router.refresh());
          }}
        >
          <Label htmlFor="phone-code">The six numbers we texted you</Label>
          <input id="phone-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className={`${inputClass} max-w-[12rem]`} />
          <button type="submit" disabled={busy} className={goClass}>
            {busy ? "Checking…" : "That's me"}
          </button>
        </form>
      )}
      <Problem>{problem}</Problem>
    </section>
  );
}
