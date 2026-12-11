"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BOOKING_STAGES,
  GUIDE_PLACEMENTS,
  RENEWAL_DECISIONS,
  VENDOR_CATEGORIES,
  bookingStageLabel,
  effectiveSponsorPhase,
  formatAustralianDate,
  placementLabel,
  vendorCategoryLabel,
  type SponsorCampaign,
  type SponsorCampaignEvent,
  type SponsorDraftInput,
} from "@/lib/sponsorships";
import {
  approveSponsorCampaign,
  endSponsorCampaign,
  pauseSponsorCampaign,
  recordSponsorResults,
  requestSponsorReview,
  saveSponsorDraft,
  setSponsorLive,
} from "./actions";

type Props = {
  campaigns: SponsorCampaign[];
  events: SponsorCampaignEvent[];
  isAdmin: boolean;
  todaySydney: string;
};

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function emptyDraft(todaySydney: string): SponsorDraftInput {
  return {
    placement_slug: "orange-fencing-guide",
    vendor_name: "",
    vendor_category: "rural_supplies",
    vendor_contact_name: "",
    vendor_contact_email: "",
    vendor_contact_phone: "",
    distribution_outlet: "",
    headline: "",
    offer_copy: "",
    offer_code: "",
    destination_url: "",
    terms_note: "",
    start_date: todaySydney,
    end_date: addDaysIso(todaySydney, 27),
    fee_ex_gst_dollars: "250.00",
    is_house_ad: false,
  };
}

function draftFromCampaign(c: SponsorCampaign): SponsorDraftInput {
  return {
    placement_slug: c.placement_slug,
    vendor_name: c.vendor_name,
    vendor_category: c.vendor_category,
    vendor_contact_name: c.vendor_contact_name ?? "",
    vendor_contact_email: c.vendor_contact_email ?? "",
    vendor_contact_phone: c.vendor_contact_phone ?? "",
    distribution_outlet: c.distribution_outlet ?? "",
    headline: c.headline,
    offer_copy: c.offer_copy,
    offer_code: c.offer_code ?? "",
    destination_url: c.destination_url,
    terms_note: c.terms_note ?? "",
    start_date: c.start_date,
    end_date: c.end_date,
    fee_ex_gst_dollars: (c.fee_ex_gst_cents / 100).toFixed(2),
    is_house_ad: c.is_house_ad,
  };
}

const inputCls =
  "mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900";

export default function SponsorDeskClient({
  campaigns,
  events,
  isAdmin,
  todaySydney,
}: Props) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SponsorDraftInput>(() => emptyDraft(todaySydney));
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pending, start] = useTransition();

  function handleEdit(c: SponsorCampaign) {
    setEditingId(c.id);
    setForm(draftFromCampaign(c));
    setStatusMsg(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleResetNew() {
    setEditingId(null);
    setForm(emptyDraft(todaySydney));
    setStatusMsg(null);
  }

  function runAction(fn: () => Promise<{ ok: boolean; message: string }>) {
    setStatusMsg(null);
    start(async () => {
      const res = await fn();
      setStatusMsg({ kind: res.ok ? "ok" : "err", text: res.message });
      if (res.ok) router.refresh();
    });
  }

  function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    runAction(async () => {
      const res = await saveSponsorDraft(editingId, form);
      if (res.ok && res.campaignId) {
        setEditingId(res.campaignId);
      }
      return res;
    });
  }

  return (
    <div className="space-y-8">
      {/* Create / Edit Draft Form */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-neutral-900">
              {editingId ? "Edit sponsorship booking" : "New guide sponsorship draft"}
            </h2>
            <p className="text-xs text-neutral-600">
              Any material edit to a previously approved campaign clears approval and resets it to Draft.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={handleResetNew}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              + New blank draft
            </button>
          )}
        </div>

        <form onSubmit={handleSaveDraft} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-neutral-800">
              Vendor / Advertiser name
              <input
                type="text"
                required
                maxLength={70}
                value={form.vendor_name}
                onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
                placeholder="e.g. Central West Ag Supplies"
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Vendor category
              <select
                value={form.vendor_category}
                onChange={(e) => setForm({ ...form, vendor_category: e.target.value })}
                className={inputCls}
              >
                {VENDOR_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {vendorCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-neutral-800">
              Guide placement
              <select
                value={form.placement_slug}
                onChange={(e) => setForm({ ...form, placement_slug: e.target.value })}
                className={inputCls}
              >
                {GUIDE_PLACEMENTS.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Start date (Sydney)
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              End date (inclusive, Sydney)
              <input
                type="date"
                required
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-neutral-800">
              Headline
              <input
                type="text"
                required
                maxLength={85}
                value={form.headline}
                onChange={(e) => setForm({ ...form, headline: e.target.value })}
                placeholder="e.g. Galvanised gates & hinge-joint packs in Orange"
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Destination URL (https:// or http://)
              <input
                type="url"
                required
                value={form.destination_url}
                onChange={(e) => setForm({ ...form, destination_url: e.target.value })}
                placeholder="https://example.com.au/orange-offer"
                className={inputCls}
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-neutral-800">
            Offer copy
            <textarea
              rows={2}
              required
              maxLength={240}
              value={form.offer_copy}
              onChange={(e) => setForm({ ...form, offer_copy: e.target.value })}
              placeholder="Plain factual offer text shown inside the Advertisement card."
              className={inputCls}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-neutral-800">
              Offer code (optional)
              <input
                type="text"
                maxLength={32}
                value={form.offer_code ?? ""}
                onChange={(e) => setForm({ ...form, offer_code: e.target.value })}
                placeholder="e.g. ORANGE28"
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Offer terms (optional)
              <input
                type="text"
                maxLength={180}
                value={form.terms_note ?? ""}
                onChange={(e) => setForm({ ...form, terms_note: e.target.value })}
                placeholder="e.g. Valid on Orange counter orders"
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-800">
              Fee (AUD ex GST)
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.fee_ex_gst_dollars}
                onChange={(e) => setForm({ ...form, fee_ex_gst_dollars: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>

          <div className="grid gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold text-neutral-700">
              Agreed print/counter outlet (private)
              <input
                type="text"
                maxLength={120}
                value={form.distribution_outlet ?? ""}
                onChange={(e) => setForm({ ...form, distribution_outlet: e.target.value })}
                placeholder="e.g. 76 Astill Dr counter / rural merchant"
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Vendor contact name (private)
              <input
                type="text"
                maxLength={80}
                value={form.vendor_contact_name ?? ""}
                onChange={(e) => setForm({ ...form, vendor_contact_name: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Vendor email (private)
              <input
                type="email"
                value={form.vendor_contact_email ?? ""}
                onChange={(e) => setForm({ ...form, vendor_contact_email: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block text-xs font-semibold text-neutral-700">
              Vendor phone (private)
              <input
                type="tel"
                maxLength={30}
                value={form.vendor_contact_phone ?? ""}
                onChange={(e) => setForm({ ...form, vendor_contact_phone: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-neutral-800">
              <input
                type="checkbox"
                checked={Boolean(form.is_house_ad)}
                onChange={(e) => setForm({ ...form, is_house_ad: e.target.checked })}
                className="h-4 w-4 rounded border-neutral-400"
              />
              <span>House promotion (Outback Fencing — tracked separately from independent cash)</span>
            </label>

            <button
              type="submit"
              disabled={pending}
              className="rounded-xl bg-green-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800 disabled:opacity-50"
            >
              {pending ? "Saving…" : editingId ? "Update draft" : "Save draft"}
            </button>
          </div>

          {statusMsg && (
            <p
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                statusMsg.kind === "ok"
                  ? "border-green-300 bg-green-50 text-green-950"
                  : "border-red-300 bg-red-50 text-red-900"
              }`}
            >
              {statusMsg.text}
            </p>
          )}
        </form>
      </section>

      {/* Bookings & Private Ledger List */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-neutral-900">
          Booked &amp; draft campaigns ({campaigns.length})
        </h2>
        {campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-sm text-neutral-600">
            No sponsorship campaigns recorded yet. Slots remain empty on public guides.
          </div>
        ) : (
          <ul className="space-y-4">
            {campaigns.map((c) => (
              <CampaignRow
                key={c.id}
                campaign={c}
                events={events.filter((ev) => ev.campaign_id === c.id).slice(0, 5)}
                isAdmin={isAdmin}
                todaySydney={todaySydney}
                pending={pending}
                onEdit={() => handleEdit(c)}
                onWorkflow={(fn) => runAction(fn)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CampaignRow({
  campaign: c,
  events,
  isAdmin,
  todaySydney,
  pending,
  onEdit,
  onWorkflow,
}: {
  campaign: SponsorCampaign;
  events: SponsorCampaignEvent[];
  isAdmin: boolean;
  todaySydney: string;
  pending: boolean;
  onEdit: () => void;
  onWorkflow: (fn: () => Promise<{ ok: boolean; message: string }>) => void;
}) {
  const phase = effectiveSponsorPhase(c, todaySydney);
  const [stage, setStage] = useState<string>(c.booking_stage);
  const [views, setViews] = useState<string>(c.reported_views?.toString() ?? "");
  const [visits, setVisits] = useState<string>(c.reported_visits?.toString() ?? "");
  const [enquiries, setEnquiries] = useState<string>(c.reported_enquiries?.toString() ?? "");
  const [renewal, setRenewal] = useState<string>(c.renewal_decision);
  const [notes, setNotes] = useState<string>(c.internal_notes ?? "");

  return (
    <li className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-neutral-900">{c.vendor_name}</h3>
            <span className="rounded-full border border-neutral-300 bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold uppercase text-neutral-800">
              {phase}
            </span>
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
              {bookingStageLabel(c.booking_stage)}
            </span>
            {c.is_house_ad && (
              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                House ad
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-neutral-600">
            {placementLabel(c.placement_slug)} · {formatAustralianDate(c.start_date)} –{" "}
            {formatAustralianDate(c.end_date)} · A${(c.fee_ex_gst_cents / 100).toFixed(2)} ex GST ·
            v{c.creative_version}
            {c.distribution_outlet ? ` · Outlet: ${c.distribution_outlet}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={onEdit}
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
          >
            Edit draft
          </button>
          {phase === "draft" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onWorkflow(() => requestSponsorReview(c.id))}
              className="rounded-lg bg-neutral-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-900"
            >
              Request review
            </button>
          )}
          {isAdmin && (phase === "in_review" || phase === "draft") && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onWorkflow(() => approveSponsorCampaign(c.id))}
              className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800"
            >
              Approve
            </button>
          )}
          {isAdmin && (phase === "approved" || phase === "paused") && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onWorkflow(() => setSponsorLive(c.id))}
              className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800"
            >
              Enable live
            </button>
          )}
          {isAdmin && phase === "live" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onWorkflow(() => pauseSponsorCampaign(c.id))}
              className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              Pause ad
            </button>
          )}
          {isAdmin && ["in_review", "approved", "live", "paused"].includes(phase) && (
            <button
              type="button"
              disabled={pending}
              onClick={() => onWorkflow(() => endSponsorCampaign(c.id))}
              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              End
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-xs">
        <p className="font-bold text-amber-950">Advertisement · {c.vendor_name}</p>
        <p className="mt-0.5 font-semibold text-neutral-900">{c.headline}</p>
        <p className="mt-0.5 text-neutral-700">{c.offer_copy}</p>
        <p className="mt-1 text-neutral-500">
          Destination: {c.destination_url}
          {c.offer_code ? ` · Code: ${c.offer_code}` : ""}
        </p>
      </div>

      {/* Private delivery ledger & results form */}
      <div className="mt-3 grid gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs sm:grid-cols-6">
        <label className="block font-semibold text-neutral-700">
          Booking stage
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          >
            {BOOKING_STAGES.map((st) => (
              <option key={st} value={st}>
                {bookingStageLabel(st)}
              </option>
            ))}
          </select>
        </label>
        <label className="block font-semibold text-neutral-700">
          Views (manual)
          <input
            type="number"
            min="0"
            value={views}
            onChange={(e) => setViews(e.target.value)}
            placeholder="Unknown"
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          />
        </label>
        <label className="block font-semibold text-neutral-700">
          Visits (manual)
          <input
            type="number"
            min="0"
            value={visits}
            onChange={(e) => setVisits(e.target.value)}
            placeholder="Unknown"
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          />
        </label>
        <label className="block font-semibold text-neutral-700">
          Enquiries reported
          <input
            type="number"
            min="0"
            value={enquiries}
            onChange={(e) => setEnquiries(e.target.value)}
            placeholder="Unknown"
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          />
        </label>
        <label className="block font-semibold text-neutral-700">
          Renewal
          <select
            value={renewal}
            onChange={(e) => setRenewal(e.target.value)}
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          >
            {RENEWAL_DECISIONS.map((rd) => (
              <option key={rd} value={rd}>
                {rd}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              onWorkflow(() =>
                recordSponsorResults(c.id, {
                  booking_stage: stage,
                  reported_views: views,
                  reported_visits: visits,
                  reported_enquiries: enquiries,
                  renewal_decision: renewal,
                  internal_notes: notes,
                })
              )
            }
            className="w-full rounded-lg border border-neutral-400 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100"
          >
            Save ledger
          </button>
        </div>
        <label className="block font-semibold text-neutral-700 sm:col-span-6">
          Delivery notes (private — outlet stock, invoice reference, reason for renewal/decline)
          <input
            type="text"
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 block w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-xs"
          />
        </label>
      </div>

      {events.length > 0 && (
        <p className="mt-2 text-[11px] text-neutral-500">
          Audit log:{" "}
          {events
            .map((ev) => `${ev.action} (v${ev.creative_version})`)
            .join(" · ")}
        </p>
      )}
    </li>
  );
}
