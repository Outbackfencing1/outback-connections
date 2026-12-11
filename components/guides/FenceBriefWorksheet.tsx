"use client";

import { useState } from "react";
import Link from "next/link";

const WORK_TYPES = ["New fence", "Repair", "Replace", "A bit of each", "Unsure"] as const;

export default function FenceBriefWorksheet() {
  const [nearestTown, setNearestTown] = useState("");
  const [timing, setTiming] = useState("");
  const [workTypes, setWorkTypes] = useState<string[]>([]);
  const [purpose, setPurpose] = useState("");
  const [lengthText, setLengthText] = useState("");
  const [gatesText, setGatesText] = useState("");
  const [stockNotes, setStockNotes] = useState("");
  const [groundNotes, setGroundNotes] = useState("");
  const [accessNotes, setAccessNotes] = useState("");
  const [copied, setCopied] = useState(false);

  function toggleWorkType(label: string) {
    setWorkTypes((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  function buildPlainBrief(): string {
    const lines = [
      `Fence quote brief (Orange / Central West NSW)`,
      `Nearest town or postcode: ${nearestTown.trim() || "—"}`,
      `When needed: ${timing.trim() || "—"}`,
      `Job type: ${workTypes.length > 0 ? workTypes.join(", ") : "—"}`,
      `Purpose: ${purpose.trim() || "—"}`,
      `Rough fence length: ${lengthText.trim() || "—"}`,
      `Gates or gateways: ${gatesText.trim() || "—"}`,
      `Stock & sections to keep fenced: ${stockNotes.trim() || "—"}`,
      `Ground conditions: ${groundNotes.trim() || "—"}`,
      `Access or timing constraints: ${accessNotes.trim() || "—"}`,
      ``,
      `Note: Exact property address, gate entry and paddock photos will be shared privately once you reply.`,
    ];
    return lines.join("\n");
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildPlainBrief());
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label="Before the fencer arrives worksheet"
      className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7 print:border-0 print:p-0 print:shadow-none"
    >
      <div className="hidden items-baseline justify-between border-b-2 border-green-800 pb-2 text-xs font-semibold text-green-900 print:flex">
        <span>Outback Connections</span>
        <span className="text-neutral-600">Orange / Central West NSW</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-neutral-900 sm:text-2xl">
            Before the fencer arrives
          </h2>
          <p className="mt-1 text-sm text-neutral-700">
            Use this sheet to describe the job when you ask a local fencing contractor for a quote.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-lg border border-green-700 bg-green-50 px-3.5 py-2 text-xs font-semibold text-green-900 hover:bg-green-100"
          >
            {copied ? "✓ Copied brief" : "Copy fence brief"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:border-green-700"
          >
            Print A4 worksheet
          </button>
        </div>
      </div>

      {/* The job */}
      <div className="mt-5 space-y-4">
        <h3 className="text-base font-bold text-green-900">The job</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-semibold text-neutral-900">Nearest town or postcode</span>
            <input
              type="text"
              value={nearestTown}
              onChange={(e) => setNearestTown(e.target.value)}
              placeholder="e.g. Orange 2800 or Molong 2866"
              className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
            />
          </label>
          <label className="block text-sm">
            <span className="font-semibold text-neutral-900">When do you need the work done?</span>
            <input
              type="text"
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              placeholder="e.g. Within 4 weeks, before shearing"
              className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
            />
          </label>
        </div>

        <fieldset>
          <legend className="sr-only">Type of fencing job</legend>
          <div className="flex flex-wrap gap-3 text-sm text-neutral-800">
            {WORK_TYPES.map((wt) => (
              <label key={wt} className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={workTypes.includes(wt)}
                  onChange={() => toggleWorkType(wt)}
                  className="h-4 w-4 rounded border-neutral-400 text-green-700"
                />
                <span>{wt}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block text-sm">
          <span className="font-semibold text-neutral-900">
            Purpose{" "}
            <span className="font-normal text-neutral-600">
              e.g. boundary, internal paddock or yards
            </span>
          </span>
          <input
            type="text"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder="Boundary renewal along creek flat"
            className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-semibold text-neutral-900">
              Rough fence length (metres or kilometres)
            </span>
            <input
              type="text"
              value={lengthText}
              onChange={(e) => setLengthText(e.target.value)}
              placeholder="e.g. 800 metres"
              className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
            />
          </label>
          <label className="block text-sm">
            <span className="font-semibold text-neutral-900">
              Gates or gateways (number and rough width)
            </span>
            <input
              type="text"
              value={gatesText}
              onChange={(e) => setGatesText(e.target.value)}
              placeholder="e.g. 2 × 12ft N-Brace gates"
              className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
            />
          </label>
        </div>
      </div>

      {/* What will affect the job? */}
      <div className="mt-6 space-y-4">
        <h3 className="text-base font-bold text-green-900">What will affect the job?</h3>

        <label className="block text-sm">
          <span className="font-semibold text-neutral-900">
            Stock to contain and any sections that must stay fenced during the work
          </span>
          <input
            type="text"
            value={stockNotes}
            onChange={(e) => setStockNotes(e.target.value)}
            placeholder="e.g. Cows and calves in west paddock; east boundary must stay stock-proof"
            className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
          />
        </label>

        <label className="block text-sm">
          <span className="font-semibold text-neutral-900">
            What is the ground like? Note slopes, rock, wet spots or heavy vegetation.
          </span>
          <input
            type="text"
            value={groundNotes}
            onChange={(e) => setGroundNotes(e.target.value)}
            placeholder="e.g. Firm clay ridge, 150m rocky shelf on northern corner"
            className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
          />
        </label>

        <label className="block text-sm">
          <span className="font-semibold text-neutral-900">
            Access or timing constraints for a crew, vehicle or equipment
          </span>
          <input
            type="text"
            value={accessNotes}
            onChange={(e) => setAccessNotes(e.target.value)}
            placeholder="e.g. Dry-weather track only; lockable gate via main drive"
            className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm print:rounded-none print:border-0 print:border-b print:border-neutral-400 print:px-0"
          />
        </label>
      </div>

      {/* Print-only sketch box matching the A4 sheet */}
      <div className="mt-6 hidden print:block">
        <h3 className="text-base font-bold text-green-900">Sketch the fence line</h3>
        <p className="mt-0.5 text-xs text-neutral-600">
          Mark the runs, approximate lengths, corners and gates. A rough drawing is enough.
        </p>
        <div className="mt-2 h-36 border border-neutral-400 bg-white" />
      </div>

      <p className="mt-5 text-xs font-medium text-neutral-600">
        🔒 Share photos, exact addresses and entry instructions privately with your chosen contractor.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5">
        <div>
          <p className="text-sm font-bold text-green-900">
            Find fencing contractors around Orange
          </p>
          <p className="text-xs text-neutral-600">
            Free local directory. Contractor order is never bought or sponsored.
          </p>
        </div>
        <Link
          href="/services/fencing-contractor/orange-nsw"
          className="inline-flex items-center rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800 print:hidden"
        >
          Browse Orange fencers →
        </Link>
      </div>
    </section>
  );
}
