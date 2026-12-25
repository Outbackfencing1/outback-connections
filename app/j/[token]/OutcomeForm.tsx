"use client";

// After the job: did it get done, who did it, what did it cost (and how many
// metres of fence), and a rating. Only someone who answered the job can be rated.
import { useState, useTransition } from "react";
import { Choices, clearsError, goClass, inputClass, Label, OFFLINE, Problem } from "@/components/fencing/bits";
import { JOB_OUTCOMES, JOB_OUTCOME_LABELS, RATING_WORDS_MAX, SOMEONE_ELSE } from "@/lib/fencing-job-intake";
import { saveOutcome } from "./actions";

const STARS = [
  { value: "5", label: "★★★★★ Great" },
  { value: "4", label: "★★★★ Good" },
  { value: "3", label: "★★★ OK" },
  { value: "2", label: "★★ Not good" },
  { value: "1", label: "★ Bad" },
];

export default function OutcomeForm({
  token,
  fencers,
  metres,
  fence,
  before,
  rating,
}: {
  token: string;
  fencers: { rank: number; title: string; can_rate: boolean }[];
  metres: number | null;
  fence: boolean;
  before: { outcome: string | null; rank: number | null; metres: number | null; cost: number | null };
  rating: { stars: number; words: string | null } | null;
}) {
  const [outcome, setOutcome] = useState(before.outcome ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const [who, setWho] = useState(before.outcome === "done" ? (before.rank ? String(before.rank) : SOMEONE_ELSE) : "");
  const them = fencers.find((f) => String(f.rank) === who);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    setSaved(false);
    start(async () => {
      const res = await saveOutcome(fd).catch(() => null);
      if (!res) setErrors({ _: OFFLINE });
      else if (res.ok) setSaved(true);
      else setErrors(res.errors);
    });
  }

  return (
    <form
      onSubmit={submit}
      onChange={(e) => {
        setSaved(false);
        clearsError(errors, setErrors)(e);
      }}
      noValidate
      className="mt-3 space-y-5"
    >
      <input type="hidden" name="token" value={token} />
      <Choices
        title="Is it done?"
        name="outcome"
        type="radio"
        options={JOB_OUTCOMES.map((o) => ({ value: o, label: JOB_OUTCOME_LABELS[o] }))}
        chosen={[outcome]}
        onPick={setOutcome}
        error={errors.outcome}
        columns=""
      />
      {outcome === "done" && (
        <>
          <Choices
            title="Who did it?"
            name="who"
            type="radio"
            options={[...fencers.map((f) => ({ value: String(f.rank), label: f.title })), { value: SOMEONE_ELSE, label: "Someone else" }]}
            chosen={[who]}
            onPick={setWho}
            error={errors.who}
            columns=""
          />
          {fence && <div>
            <Label htmlFor="done-metres">How many metres?</Label>
            <input id="done-metres" name="metres" inputMode="decimal" maxLength={30} defaultValue={before.metres ?? metres ?? ""} aria-describedby="done-metres-problem" className={`${inputClass} max-w-[12rem]`} />
            <Problem id="done-metres-problem">{errors.metres}</Problem>
          </div>}
          <div>
            <Label htmlFor="done-cost">What did it cost all up?</Label>
            <input id="done-cost" name="cost" inputMode="decimal" maxLength={30} placeholder="$12,500" defaultValue={before.cost ?? ""} aria-describedby="done-cost-hint done-cost-problem" className={`${inputClass} max-w-[12rem]`} />
            <p id="done-cost-hint" className="mt-1 text-base text-neutral-700">
              Rough is fine, or leave it blank. Only our team sees the cost. The finished job moves them up the list.
            </p>
            <Problem id="done-cost-problem">{errors.cost}</Problem>
          </div>
          {them?.can_rate && (
            <>
              <Choices
                title={`How was ${them.title}?`}
                name="stars"
                type="radio"
                options={STARS}
                chosen={rating ? [String(rating.stars)] : []}
                error={errors.stars}
                columns=""
              />
              <div>
                <Label htmlFor="done-words">Anything other farmers should know?</Label>
                <textarea id="done-words" name="words" rows={3} maxLength={RATING_WORDS_MAX} defaultValue={rating?.words ?? ""} aria-describedby="done-words-hint done-words-problem" className={`${inputClass} py-3`} />
                <p id="done-words-hint" className="mt-1 text-base text-neutral-700">
                  You can skip this. It shows as &ldquo;a farmer&rdquo; near your town, never your name, once we&apos;ve had a look.
                </p>
                <Problem id="done-words-problem">{errors.words}</Problem>
              </div>
            </>
          )}
        </>
      )}
      <Problem>{errors._}</Problem>
      <button type="submit" disabled={busy} className={goClass}>
        {busy ? "Saving…" : "Save"}
      </button>
      {saved && (
        <p role="status" className="text-base font-semibold text-green-800">
          Thanks, that&apos;s saved.
        </p>
      )}
    </form>
  );
}
