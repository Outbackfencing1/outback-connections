"use client";

// Four answers and you see three fencers. Built for a phone in a paddock: big
// targets, number keypads, and nothing typed is lost when one needs fixing.
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Choices, clearsError, countStep, goClass, inputClass, Label, OFFLINE, Problem, Trap } from "@/components/fencing/bits";
import { SKILL_OPTIONS } from "@/lib/fencers";
import { NOT_SURE, TIMING_CHOICES } from "@/lib/fencing-job-intake";
import { postJob } from "./actions";

const NEEDS = [...SKILL_OPTIONS.map((s) => ({ value: s.slug as string, label: s.label })), { value: NOT_SURE, label: "Not sure" }];
const WHEN = TIMING_CHOICES.map((t) => ({ value: t.slug as string, label: t.label }));

export default function JobForm({ postcode, wanted = null }: { postcode: string; wanted?: string | null }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const counted = useRef(false);

  function started() {
    if (counted.current) return;
    counted.current = true;
    countStep({ step: "started" });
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

  const clear = clearsError(errors, setErrors);
  const working = busy || leaving;
  const count = Object.keys(errors).filter((k) => k !== "_").length;
  return (
    <form
      onSubmit={submit}
      onChange={(e) => {
        started();
        clear(e);
      }}
      noValidate
      className="space-y-6"
    >
      {wanted && <input type="hidden" name="for" value={wanted} />}
      <Choices title="What do you need?" name="skill" type="radio" options={NEEDS} error={errors.skill} />
      <div>
        <Label htmlFor="job-postcode">Postcode of the job</Label>
        <input id="job-postcode" name="postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} defaultValue={postcode} aria-describedby="postcode-problem" className={`${inputClass} max-w-[10rem]`} />
        <Problem id="postcode-problem">{errors.postcode}</Problem>
      </div>
      <div>
        <Label htmlFor="job-metres">About how many metres?</Label>
        <input id="job-metres" name="metres" inputMode="decimal" maxLength={20} placeholder="800" aria-describedby="metres-hint metres-problem" className={`${inputClass} max-w-[10rem]`} />
        <p id="metres-hint" className="mt-1 text-base text-neutral-700">A guess is fine. Leave it blank if you don&apos;t know.</p>
        <Problem id="metres-problem">{errors.metres}</Problem>
      </div>
      <Choices title="When?" name="timing" type="radio" options={WHEN} error={errors.timing} />
      <Trap />
      <div>
        <Problem>{errors._ ?? (count > 1 ? `${count} answers above need fixing.` : count === 1 ? "One answer above needs fixing." : undefined)}</Problem>
        <button type="submit" disabled={working} className={`${goClass} mt-2`}>
          {working ? "Finding fencers…" : wanted ? "Next: text them" : "Show me the best three"}
        </button>
        <p className="mt-2 text-base text-neutral-700">Free. You text them yourself, so nobody gets your number until you do.</p>
      </div>
    </form>
  );
}
