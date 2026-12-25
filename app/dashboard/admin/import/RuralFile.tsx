"use client";

// The rural businesses file, checked before anything is imported: what's new,
// what we already have, and what was refused and why. Saves nothing itself.
import { useState } from "react";
import type { DirectoryImportRecord } from "@/lib/directory-records";
import { planRuralImport, type ImportPlan, type RowResult } from "@/lib/rural-import";
import { whatsListed } from "./actions";

/** The most the import takes in one go. */
const BATCH = 500;

export default function RuralFile({ onUse }: { onUse: (records: DirectoryImportRecord[]) => void }) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState<number | null>(null);

  async function check(file: File) {
    setBusy(true);
    setPlan(null);
    setUsed(null);
    const known = await whatsListed().catch(() => null);
    setPlan(
      known?.ok
        ? planRuralImport(await file.text(), { categories: new Map(known.categories), listed: known.listed }, file.name)
        : { ok: false, message: known?.message ?? "That didn't go through. Try again." }
    );
    setBusy(false);
  }

  const parts = plan?.ok ? Math.ceil(plan.records.length / BATCH) : 0;
  return (
    <div className="mb-4 rounded-xl border-2 border-green-700 bg-white p-4">
      <label htmlFor="rural-file" className="block text-base font-bold text-neutral-900">
        Rural businesses file (rural_businesses.csv)
      </label>
      <p className="mt-1 text-sm text-neutral-700">Checks every row first. Nothing is saved until you import it below.</p>
      <input
        id="rural-file"
        type="file"
        accept=".csv,text/csv"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void check(f);
        }}
        className="mt-2 block text-sm"
      />
      {busy && <p className="mt-3 text-sm">Checking…</p>}
      {plan && !plan.ok && <p className="mt-3 text-base font-semibold text-red-800">{plan.message}</p>}
      {plan?.ok && (
        <div role="status" className="mt-3 text-sm text-neutral-900">
          <p className="text-lg font-bold">
            {plan.records.length} new, {plan.duplicates.length} already listed, {plan.refused.length} refused, of {plan.rows}.
          </p>
          <Counts title="New by category" items={plan.byCategory} />
          <Counts title="No category of their own yet" items={plan.proposed} />
          <Rows title="Refused" rows={plan.refused} />
          <Rows title="Already listed" rows={plan.duplicates} />
          <div className="mt-3 flex flex-wrap gap-2">
            {Array.from({ length: parts }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  onUse(plan.records.slice(i * BATCH, (i + 1) * BATCH));
                  setUsed(i);
                }}
                className="min-h-11 rounded-lg bg-neutral-800 px-4 text-sm font-semibold text-white"
              >
                {parts === 1 ? "Put the new ones in the box below" : `Put part ${i + 1} of ${parts} in the box below`}
              </button>
            ))}
          </div>
          {used !== null && <p className="mt-2">In the box. Now press Preview.</p>}
        </div>
      )}
    </div>
  );
}

function Counts({ title, items }: { title: string; items: [string, number][] }) {
  if (items.length === 0) return null;
  return (
    <p className="mt-1">
      <strong>{title}:</strong> {items.map(([k, n]) => `${k} ${n}`).join(", ")}
    </p>
  );
}

function Rows({ title, rows }: { title: string; rows: RowResult[] }) {
  if (rows.length === 0) return null;
  return (
    <details className="mt-1">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline">
        {title} ({rows.length})
      </summary>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.row}>
            Row {r.row}, {r.name}: {r.why}
          </li>
        ))}
      </ul>
    </details>
  );
}
