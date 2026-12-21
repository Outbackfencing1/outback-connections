"use client";

// Four answers, one code, done. Built for a phone in a paddock: big targets,
// number keypads, and nothing typed is lost when an answer needs fixing.
import { useEffect, useRef, useState, useTransition } from "react";
import { SKILL_OPTIONS } from "@/lib/fencers";
import { DETAILS_MAX, NOT_SURE } from "@/lib/fencing-job-intake";
import type { JobResult } from "@/lib/fencing-job-match";
import { distanceLabel } from "@/lib/postcode-coords";
import { finishJob, resendCode, startJob } from "./actions";

const input = "mt-1 min-h-14 w-full rounded-xl border border-neutral-400 bg-white px-4 text-xl";
const go = "min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white shadow-sm hover:bg-green-800 disabled:bg-neutral-400";
const OFFLINE = "That didn't go through. Check your signal and try again.";

function Problem({ id, children }: { id: string; children?: string }) {
  return children ? (
    <p id={id} role="alert" className="mt-2 text-base font-semibold text-red-800">
      {children}
    </p>
  ) : null;
}

export default function JobForm({ postcode, practiceCode }: { postcode: string; practiceCode: string | null }) {
  const [answers, setAnswers] = useState({ skill: "", postcode });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<{ jobId: string; mobile: string } | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeNote, setCodeNote] = useState("");
  const [result, setResult] = useState<JobResult | null>(null);
  const [busy, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = result ? "done" : sent ? "code" : "form";

  useEffect(() => {
    if (stage === "form") return;
    window.scrollTo({ top: 0 });
    heading.current?.focus();
  }, [stage]);

  /** A warning goes as soon as that answer is changed. */
  function changed(e: React.FormEvent<HTMLFormElement>) {
    const name = (e.target as HTMLInputElement).name;
    if (errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    start(async () => {
      const res = await startJob(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      setAnswers({ skill: String(fd.get("skill") ?? ""), postcode: String(fd.get("postcode") ?? "") });
      setCode("");
      setCodeError("");
      setCodeNote("");
      setSent({ jobId: res.jobId, mobile: res.mobile });
    });
  }

  function check(e: React.FormEvent) {
    e.preventDefault();
    if (!sent) return;
    setCodeError("");
    setCodeNote("");
    start(async () => {
      const res = await finishJob({ jobId: sent.jobId, code, ...answers }).catch(() => null);
      if (!res) setCodeError(OFFLINE);
      else if (res.ok) setResult(res.result);
      else {
        setCodeError(res.message);
        if (res.startAgain) setSent(null);
      }
    });
  }

  function again() {
    if (!sent) return;
    setCodeError("");
    start(async () => {
      const res = await resendCode(sent.jobId).catch(() => null);
      if (!res) setCodeError(OFFLINE);
      else if (res.ok) setCodeNote(res.message);
      else setCodeError(res.message);
    });
  }

  if (result) {
    const told = result.outcome === "told";
    return (
      <div className="rounded-2xl border-2 border-green-700 bg-green-50 p-5">
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold text-neutral-900 outline-none">
          {told ? "Done. We've texted three fencers." : "Got it. We'll ring around for you."}
        </h2>
        {told ? (
          <>
            <ul className="mt-3 space-y-2">
              {result.fencers.map((f) => (
                <li key={f.title} className="rounded-lg bg-white px-4 py-3 text-lg">
                  <strong>{f.title}</strong>
                  {f.distance_km !== null && <span className="block text-base text-neutral-700">{distanceLabel(f.distance_km)}</span>}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-base text-neutral-800">They have your number and should ring you. Say yes to whoever suits.</p>
          </>
        ) : (
          <p className="mt-3 text-base text-neutral-800">
            {result.fencers.length > 0
              ? "We found fencers who suit, but we need to ring them ourselves to pass it on. We'll be in touch."
              : "We don't have three confirmed fencers for this one yet. Someone from our team in Orange will ring around, then ring you."}
          </p>
        )}
        <p className="mt-3 text-base text-neutral-800">
          Your job number is <strong>{result.reference}</strong>.
          {told && " In two weeks we'll text once to ask how it went."}
        </p>
        {practiceCode && (
          <p className="mt-4 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">
            Draft: these are made-up fencers. Nothing was saved and nobody was texted.
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      {sent && (
        <form onSubmit={check} noValidate>
          <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold text-neutral-900 outline-none">
            Enter the code
          </h2>
          <p className="mt-2 text-lg text-neutral-800">
            {practiceCode ? (
              <>
                Draft: no text was sent. The code is <strong>{practiceCode}</strong>.
              </>
            ) : (
              <>
                We texted six digits to <strong>{sent.mobile}</strong>.
              </>
            )}
          </p>
          <label htmlFor="job-code" className="mt-4 block text-lg font-bold">
            Code
          </label>
          <input
            id="job-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={9}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-describedby="code-problem"
            aria-invalid={!!codeError}
            className={`${input} max-w-[14rem] tracking-[0.3em]`}
          />
          <Problem id="code-problem">{codeError}</Problem>
          {codeNote && (
            <p role="status" className="mt-2 text-base font-semibold text-green-800">
              {codeNote}
            </p>
          )}
          <button type="submit" disabled={busy} className={`${go} mt-4`}>
            {busy ? "Checking…" : "Post my job"}
          </button>
          <div className="mt-4 flex flex-wrap gap-x-6">
            <button type="button" onClick={again} disabled={busy} className="min-h-12 text-base font-semibold text-green-800 underline">
              Send a new code
            </button>
            <button type="button" onClick={() => setSent(null)} disabled={busy} className="min-h-12 text-base font-semibold text-neutral-700 underline">
              Change my answers
            </button>
          </div>
        </form>
      )}

      {/* Kept on the page (hidden) so going back keeps every answer. */}
      <form onSubmit={submit} onChange={changed} noValidate hidden={!!sent} className="space-y-6">
        <fieldset aria-describedby="skill-problem">
          <legend className="text-lg font-bold text-neutral-900">What do you need?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[...SKILL_OPTIONS, { slug: NOT_SURE, label: "Not sure" }].map((s) => (
              <label
                key={s.slug}
                className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-neutral-300 bg-white px-4 text-lg has-[:checked]:border-green-700 has-[:checked]:bg-green-50"
              >
                <input type="radio" name="skill" value={s.slug} className="h-5 w-5 shrink-0 accent-green-700" />
                {s.label}
              </label>
            ))}
          </div>
          <Problem id="skill-problem">{errors.skill}</Problem>
        </fieldset>

        <div>
          <label htmlFor="job-postcode" className="text-lg font-bold text-neutral-900">
            Postcode of the job
          </label>
          <input id="job-postcode" name="postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} defaultValue={postcode} aria-describedby="postcode-problem" className={`${input} block max-w-[10rem]`} />
          <Problem id="postcode-problem">{errors.postcode}</Problem>
        </div>

        <div>
          <label htmlFor="job-mobile" className="text-lg font-bold text-neutral-900">
            Your mobile
          </label>
          <input id="job-mobile" name="mobile" type="tel" autoComplete="tel" maxLength={20} aria-describedby="mobile-problem" className={`${input} block max-w-xs`} />
          <p className="mt-1 text-base text-neutral-700">We text a code to check it&apos;s you. No password.</p>
          <Problem id="mobile-problem">{errors.mobile}</Problem>
        </div>

        <div>
          <label htmlFor="job-details" className="text-lg font-bold text-neutral-900">
            Anything else? <span className="font-normal text-neutral-600">(you can skip this)</span>
          </label>
          <textarea id="job-details" name="details" rows={2} maxLength={DETAILS_MAX} placeholder="About 800 m, some steep bits, before lambing" aria-describedby="details-problem" className="mt-1 w-full rounded-xl border border-neutral-400 bg-white px-4 py-3 text-lg" />
          <Problem id="details-problem">{errors.details}</Problem>
        </div>

        {/* Bots fill this in. People never see it. */}
        <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-3 text-base text-neutral-900">
            <input type="checkbox" name="consent" value="yes" aria-describedby="consent-problem" className="mt-0.5 h-6 w-6 shrink-0 accent-green-700" />
            <span>
              Give my number and job to up to three fencers and your team, and text me once in two weeks to ask how it went.
            </span>
          </label>
          <Problem id="consent-problem">{errors.consent}</Problem>
        </div>

        <div>
          <Problem id="form-problem">{errors._}</Problem>
          <button type="submit" disabled={busy} className={`${go} mt-2`}>
            {busy ? "One moment…" : "Text me the code"}
          </button>
        </div>
      </form>
    </>
  );
}
