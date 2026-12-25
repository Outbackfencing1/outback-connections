"use client";

import { useState, useTransition } from "react";
import { Choices, clearsError, goClass, inputClass, Label, OFFLINE, Problem, Trap } from "@/components/fencing/bits";
import { FIX_KINDS } from "@/lib/fix-request";
import { sendFix } from "./actions";

export default function FixForm({ slug, hasNumber }: { slug: string; hasNumber: boolean }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);
  const [busy, start] = useTransition();

  if (done) {
    return (
      <p role="status" className="rounded-2xl border border-green-300 bg-green-50 p-4 text-lg font-semibold text-green-950">
        {done}
      </p>
    );
  }
  return (
    <form
      noValidate
      className="space-y-6"
      onChange={clearsError(errors, setErrors)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setErrors({});
        start(async () => {
          const res = await sendFix(slug, fd).catch(() => null);
          if (!res) setErrors({ _: OFFLINE });
          else if (res.ok) setDone(res.message);
          else setErrors(res.errors);
        });
      }}
    >
      <Choices
        title="What would you like?"
        name="kind"
        type="radio"
        options={FIX_KINDS.filter((k) => hasNumber || k.value !== "hide_number")}
        error={errors.kind}
        columns=""
      />
      <div>
        <Label htmlFor="fix-message">Anything to tell us?</Label>
        <textarea id="fix-message" name="message" rows={3} maxLength={1000} aria-describedby="fix-message-problem" className={`${inputClass} py-3`} />
        <Problem id="fix-message-problem">{errors.message}</Problem>
      </div>
      <div>
        <Label htmlFor="fix-reply">Your phone or email, if you want an answer</Label>
        <input id="fix-reply" name="reply_to" maxLength={120} aria-describedby="fix-reply-problem" className={inputClass} />
        <Problem id="fix-reply-problem">{errors.reply_to}</Problem>
      </div>
      <Trap />
      <div>
        <Problem>{errors._}</Problem>
        <button type="submit" disabled={busy} className={`${goClass} mt-2`}>
          {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}
