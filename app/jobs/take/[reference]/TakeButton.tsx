"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { goClass, OFFLINE, Problem } from "@/components/fencing/bits";
import { takeJob } from "./actions";

export default function TakeButton({ reference }: { reference: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const [busy, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const res = await takeJob(reference).catch(() => null);
            if (!res) setProblem(OFFLINE);
            else if (res.ok) router.push(res.href);
            else setProblem(res.error);
          })
        }
        className={goClass}
      >
        {busy ? "Getting their number…" : "I can do it"}
      </button>
      <p className="mt-2 text-base text-neutral-700">You&apos;ll get their number to ring or text. Only take it if you can do it.</p>
      <Problem>{problem}</Problem>
    </>
  );
}
