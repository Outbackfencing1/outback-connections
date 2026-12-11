"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { advanceDarylHandoff } from "./actions";

type Props = {
  businessId: string;
  fromHandoff: "handed_to_daryl" | "quoted_by_sales" | "order_placed" | "paid";
  label: string;
};

export default function DarylStepButton({ businessId, fromHandoff, label }: Props) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setMessage(null);
    startTransition(async () => {
      const result = await advanceDarylHandoff({ businessId, fromHandoff, note });
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) {
        setNote("");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={2000}
        placeholder="Optional note (price, order no.)"
        aria-label="Optional note"
        className="block w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
      />
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="w-full rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white hover:bg-green-800 disabled:opacity-60"
      >
        {pending ? "Saving…" : label}
      </button>
      {message && (
        <p
          role="status"
          className={`text-xs ${message.ok ? "text-green-800" : "text-red-700"}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
