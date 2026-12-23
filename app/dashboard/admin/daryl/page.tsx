import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listingHref } from "@/lib/format";
import {
  DARYL_BUCKETS,
  DARYL_NEXT_STEP,
  bucketDarylRows,
  isFollowUpOverdue,
  selectDarylRows,
  type DarylQueueRow,
} from "@/lib/daryl-queue";
import type { OutreachStatus } from "@/lib/outreach-statuses";
import DarylStepButton from "./DarylStepButton";

export const metadata = {
  title: "Daryl's sales queue — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const VIEW = "admin_contractor_outreach";
const ROW_LIMIT = 500;

type Row = {
  business_id: string;
  business_name: string;
  suburb: string | null;
  postcode: string | null;
  state_code: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  website_url: string | null;
  category_label: string | null;
  listing_slug: string | null;
  listing_kind: string | null;
  listing_status: string | null;
  outreach_status: OutreachStatus | null;
  assigned_name: string | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  latest_note: string | null;
};

export default async function DarylQueuePage() {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/signin?next=/dashboard/admin/daryl");

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!(profile?.is_admin || profile?.is_staff)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Daryl&apos;s sales queue</h1>
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
          Staff and admins only
        </p>
        <p className="mt-8 text-sm">
          <Link href="/dashboard" className="underline">
            ← Back to dashboard
          </Link>
        </p>
      </div>
    );
  }

  const { data, error } = await supabase
    .from(VIEW)
    .select(
      `business_id, business_name, suburb, postcode, state_code,
       contact_phone, contact_email, website_url, category_label,
       listing_slug, listing_kind, listing_status,
       outreach_status, assigned_name, last_contacted_at, next_follow_up_at, latest_note`
    )
    .or("latest_note.ilike.%handoff=%,assigned_name.eq.Daryl")
    .limit(ROW_LIMIT);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Daryl&apos;s sales queue</h1>
        <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
          Couldn&apos;t load the queue: {error.message}. Don&apos;t read this as an empty queue.
        </p>
      </div>
    );
  }

  // The directory view blanks the follow-up date once a profile is claimed. A sale to a
  // claimed business still needs its chase date, so read it from the outreach row.
  const viewRows = selectDarylRows((data ?? []) as Row[]);
  const followUps = new Map<string, string | null>();
  let followUpError: string | null = null;
  for (let i = 0; i < viewRows.length && !followUpError; i += 100) {
    const { data: dates, error: datesError } = await supabase
      .from("business_outreach")
      .select("business_id, next_follow_up_at")
      .in(
        "business_id",
        viewRows.slice(i, i + 100).map((r) => r.business_id)
      );
    if (datesError) followUpError = datesError.message;
    for (const d of dates ?? []) followUps.set(d.business_id, d.next_follow_up_at);
  }
  if (followUpError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Daryl&apos;s sales queue</h1>
        <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
          Couldn&apos;t load the follow-up dates: {followUpError}. Refresh to try again.
        </p>
      </div>
    );
  }
  const rows = viewRows.map((r) => ({
    ...r,
    next_follow_up_at: followUps.get(r.business_id) ?? null,
  }));
  const buckets = bucketDarylRows(rows);
  const truncated = (data?.length ?? 0) >= ROW_LIMIT;
  const openCount =
    buckets.to_quote.length + buckets.quoted.length + buckets.ordered.length + buckets.to_dispatch.length;
  const overdue = [...buckets.to_quote, ...buckets.quoted].filter((r) =>
    isFollowUpOverdue(r.next_follow_up_at)
  ).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Daryl&apos;s sales queue</h1>
        <Link href="/dashboard/admin/contractor-outreach" className="text-sm underline">
          ← Outreach workspace
        </Link>
      </div>
      <p className="mt-2 max-w-3xl text-sm text-neutral-700">
        Product enquiries Ali has handed over. Move each one along as it goes from quote to
        dispatch. This is separate from directory claims: a claimed profile is not a sale.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="To quote" value={buckets.to_quote.length} tone="border-amber-300" />
        <Stat label="Quoted" value={buckets.quoted.length} tone="border-blue-200" />
        <Stat label="Open in total" value={openCount} tone="border-neutral-200" />
        <Stat label="Follow-ups overdue" value={overdue} tone="border-red-300" />
      </div>

      {truncated && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Showing the first {ROW_LIMIT} matching rows. Some may be missing.
        </p>
      )}

      {rows.length === 0 && (
        <p className="mt-6 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-sm text-neutral-700">
          Nothing handed over yet. When Ali clicks &ldquo;Hand Product Enquiry to Daryl&rdquo; in
          the outreach workspace, it shows up here.
        </p>
      )}

      {DARYL_BUCKETS.map((bucket) => {
        const list = buckets[bucket.key];
        if (list.length === 0) return null;
        return (
          <section key={bucket.key} className="mt-8" aria-labelledby={`h-${bucket.key}`}>
            <h2 id={`h-${bucket.key}`} className="text-lg font-bold">
              {bucket.title}{" "}
              <span className="text-sm font-normal text-neutral-500">({list.length})</span>
            </h2>
            <p className="text-xs text-neutral-600">{bucket.hint}</p>
            <ul className="mt-3 space-y-3">
              {list.map((row) => (
                <QueueCard key={row.business_id} row={row} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`rounded-xl border bg-white p-3 ${tone}`}>
      <p className="text-2xl font-bold tabular-nums">{value.toLocaleString("en-AU")}</p>
      <p className="mt-1 text-xs text-neutral-600">{label}</p>
    </div>
  );
}

function QueueCard({ row }: { row: DarylQueueRow<Row> }) {
  const blocked = row.meta.consent === "do_not_contact" || row.outreach_status === "do_not_contact";
  const overdue = isFollowUpOverdue(row.next_follow_up_at) && row.handoff !== "fulfilled";
  const step = DARYL_NEXT_STEP[row.handoff];
  const publicPath =
    row.listing_slug && row.listing_status === "active"
      ? listingHref(row.listing_kind || "service_offering", row.listing_slug)
      : null;
  const website = safeHttpUrl(row.website_url);
  const place = [row.suburb, [row.state_code, row.postcode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");

  return (
    <li
      className={`grid gap-4 rounded-xl border bg-white p-4 sm:grid-cols-[1fr_16rem] ${
        overdue ? "border-amber-300 bg-amber-50/40" : "border-neutral-200"
      }`}
    >
      <div className="min-w-0 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-neutral-900">{row.business_name}</p>
          {overdue && (
            <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-950">
              Follow-up due
            </span>
          )}
          {blocked && (
            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-800">
              Do not contact
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-neutral-600">
          {[row.category_label, place].filter(Boolean).join(" · ") || "Location missing"}
        </p>

        <div className="mt-2 space-y-1 text-xs">
          {row.contact_phone ? (
            blocked ? (
              <p className="text-neutral-600">{row.contact_phone}</p>
            ) : (
              <p>
                <a href={`tel:${row.contact_phone.replace(/[^\d+]/g, "")}`} className="font-medium text-green-800 underline">
                  {row.contact_phone}
                </a>
              </p>
            )
          ) : (
            <p className="text-neutral-400">No phone</p>
          )}
          {row.contact_email &&
            (blocked ? (
              <p className="break-all text-neutral-600">{row.contact_email}</p>
            ) : (
              <p className="break-all">
                <a href={`mailto:${row.contact_email}`} className="text-green-800 underline">
                  {row.contact_email}
                </a>
              </p>
            ))}
          <p className="flex flex-wrap gap-x-3">
            {website && (
              <a href={website} target="_blank" rel="noreferrer" className="text-green-800 underline">
                Website ↗
              </a>
            )}
            {publicPath && (
              <Link href={publicPath} target="_blank" className="text-green-800 underline">
                Public listing ↗
              </Link>
            )}
          </p>
        </div>

        {row.meta.relevantProduct &&
          row.meta.relevantProduct !== "None — Free Rural Hub Listing Only" && (
            <p className="mt-2 text-xs font-medium text-neutral-800">
              Product: {row.meta.relevantProduct}
            </p>
          )}
        {row.meta.cleanNote && (
          <p className="mt-1 whitespace-pre-line text-xs text-neutral-700">{row.meta.cleanNote}</p>
        )}
        <p className="mt-2 text-xs text-neutral-500">
          Last contact {formatDate(row.last_contacted_at)} · Follow-up {formatDate(row.next_follow_up_at)}
        </p>
      </div>

      <div className="sm:border-l sm:border-neutral-100 sm:pl-4">
        {step && !blocked ? (
          <DarylStepButton
            businessId={row.business_id}
            fromHandoff={row.handoff as "handed_to_daryl" | "quoted_by_sales" | "order_placed" | "paid"}
            label={step.label}
          />
        ) : (
          <p className="text-xs text-neutral-500">
            {blocked ? "Contact blocked, so no actions." : "Finished."}
          </p>
        )}
      </div>
    </li>
  );
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-AU", { dateStyle: "medium", timeZone: "Australia/Sydney" }).format(d);
}

function safeHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
