"use client";

// Putting the job on the jobs board: a first name, a mobile and a tick. Only
// people with a page we've looked at get the number, five at most.
import { useState, useTransition } from "react";
import { clearsError, goClass, inputClass, Label, OFFLINE, Problem, quietClass } from "@/components/fencing/bits";
import { putOnBoard, takeOffBoard } from "./actions";

export default function BoardForm({ token, on, open: startOpen }: { token: string; on: boolean; open: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [up, setUp] = useState(on);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();

  function send(action: typeof putOnBoard, fd: FormData, then: boolean) {
    setErrors({});
    start(async () => {
      const res = await action(fd).catch(() => null);
      if (!res) setErrors({ _: OFFLINE });
      else if (res.ok) setUp(then);
      else setErrors(res.errors);
    });
  }

  return (
    <section aria-labelledby="board" className="mt-6 rounded-2xl border border-neutral-300 bg-white p-4">
      <h2 id="board" className="text-lg font-bold text-neutral-900">
        {up ? "It's on the jobs board" : startOpen ? "Put it on the jobs board" : "Want more people to see it?"}
      </h2>
      {up ? (
        <>
          <p role="status" className="mt-1 text-base text-neutral-800">
            People who can do it will ring or text you. Five at most, and it comes down by itself after 30 days.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const fd = new FormData();
              fd.set("token", token);
              send(takeOffBoard, fd, false);
            }}
            className="mt-1 min-h-11 text-base font-semibold text-neutral-800 underline"
          >
            Take it off the board
          </button>
          <Problem>{errors._}</Problem>
        </>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className={`${quietClass} mt-3`}>
          Put it on the jobs board
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(putOnBoard, new FormData(e.currentTarget), true);
          }}
          onChange={clearsError(errors, setErrors)}
          noValidate
          className="mt-3 space-y-4"
        >
          <input type="hidden" name="token" value={token} />
          <div>
            <Label htmlFor="board-name">Your first name</Label>
            <input id="board-name" name="name" autoComplete="given-name" maxLength={80} aria-describedby="board-name-problem" className={inputClass} />
            <Problem id="board-name-problem">{errors.name}</Problem>
          </div>
          <div>
            <Label htmlFor="board-mobile">Your mobile</Label>
            <input id="board-mobile" name="mobile" type="tel" autoComplete="tel" maxLength={20} aria-describedby="board-mobile-problem" className={inputClass} />
            <Problem id="board-mobile-problem">{errors.mobile}</Problem>
          </div>
          <div>
            <label className="flex cursor-pointer items-start gap-3 text-base text-neutral-900">
              <input type="checkbox" name="consent" value="yes" className="mt-0.5 h-6 w-6 shrink-0 accent-green-700" />
              <span>Give my name and number to people who can do it. Everyone else only sees the job and the town.</span>
            </label>
            <Problem>{errors.consent}</Problem>
          </div>
          <Problem>{errors._}</Problem>
          <button type="submit" disabled={busy} className={goClass}>
            {busy ? "Putting it up…" : "Put it up"}
          </button>
        </form>
      )}
    </section>
  );
}
