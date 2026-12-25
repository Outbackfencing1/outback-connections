"use client";

// Any rural job: tap the kind of work, say what needs doing, where and when.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { postJob } from "@/app/post/fencing-job/actions";
import { Choices, clearsError, countStep, goClass, inputClass, Label, OFFLINE, Problem, Trap } from "@/components/fencing/bits";
import { NOTES_MAX, TIMING_CHOICES } from "@/lib/fencing-job-intake";
import { postWorkHref } from "@/lib/job-form";
import { isFencingWork, WORK_TYPES, workType } from "@/lib/work-types";

const WHEN = TIMING_CHOICES.map((t) => ({ value: t.slug as string, label: t.label }));

export default function WorkForm({ postcode, work: start0, wanted }: { postcode: string; work: string | null; wanted: string | null }) {
  const router = useRouter();
  const [work, setWork] = useState(start0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const counted = useRef(false);

  function pick(slug: string) {
    if (isFencingWork(slug)) return router.push(postWorkHref({ work: slug, postcode }));
    setWork(slug);
    window.scrollTo({ top: 0 });
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    start(async () => {
      const res = await postJob(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      setLeaving(true);
      router.push(res.href);
    });
  }

  if (!work) {
    return (
      <ul className="grid gap-2 sm:grid-cols-2">
        {WORK_TYPES.map((w) => (
          <li key={w.slug}>
            <button
              type="button"
              onClick={() => pick(w.slug)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border-2 border-neutral-300 bg-white px-4 text-left text-lg font-semibold text-neutral-900 hover:border-green-700"
            >
              {w.label}
              <span aria-hidden="true">›</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  const kind = workType(work);
  const working = busy || leaving;
  const count = Object.keys(errors).filter((k) => k !== "_").length;
  const clear = clearsError(errors, setErrors);
  return (
    <form
      onSubmit={submit}
      onChange={(e) => {
        if (!counted.current) countStep({ step: "started" });
        counted.current = true;
        clear(e);
      }}
      noValidate
      className="space-y-6"
    >
      <input type="hidden" name="work" value={work} />
      {wanted && <input type="hidden" name="for" value={wanted} />}
      {!wanted && (
        <p className="flex flex-wrap items-center gap-x-3 text-lg font-bold text-neutral-900">
          {kind.label}
          <button type="button" onClick={() => setWork(null)} className="min-h-11 text-base font-semibold text-green-800 underline">
            Change
          </button>
        </p>
      )}
      <div>
        <Label htmlFor="work-notes">What needs doing?</Label>
        <textarea id="work-notes" name="notes" rows={3} maxLength={NOTES_MAX} placeholder={kind.example} aria-describedby="notes-problem" className={`${inputClass} py-3`} />
        <Problem id="notes-problem">{errors.notes}</Problem>
      </div>
      <div>
        <Label htmlFor="work-postcode">Postcode of the job</Label>
        <input id="work-postcode" name="postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} defaultValue={postcode} aria-describedby="postcode-problem" className={`${inputClass} max-w-[10rem]`} />
        <Problem id="postcode-problem">{errors.postcode}</Problem>
      </div>
      <Choices title="When?" name="timing" type="radio" options={WHEN} error={errors.timing} />
      <Trap />
      <div>
        <Problem>{errors._ ?? (count > 1 ? `${count} answers above need fixing.` : count === 1 ? "One answer above needs fixing." : undefined)}</Problem>
        <button type="submit" disabled={working} className={`${goClass} mt-2`}>
          {working ? "Finding people…" : wanted ? "Next: get in touch" : "Show me the best three"}
        </button>
        <p className="mt-2 text-base text-neutral-700">Free. You text or ring them yourself, so nobody gets your number until you do.</p>
      </div>
    </form>
  );
}
