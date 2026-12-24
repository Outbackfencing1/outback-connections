// lib/daryl-queue.ts
// Pure helpers for the Daryl sales queue (/dashboard/admin/daryl).
// A row is "Daryl's" when its durable outreach metadata carries a product
// handoff state other than "none". Handoff state is separate from directory
// participation: a claimed profile is never treated as a sale.
import {
  parseSalesMetaFromNote,
  type DarylHandoffState,
  type OutreachStatus,
  type ParsedSalesMeta,
} from "@/lib/outreach-statuses";

export type DarylQueueInput = {
  business_id: string;
  outreach_status: OutreachStatus | null;
  latest_note: string | null;
  next_follow_up_at: string | null;
  last_contacted_at: string | null;
  business_name: string;
};

export type DarylQueueRow<T extends DarylQueueInput> = T & {
  meta: ParsedSalesMeta;
  handoff: Exclude<DarylHandoffState, "none">;
};

export type DarylBucketKey = "to_quote" | "quoted" | "ordered" | "to_dispatch" | "fulfilled";

export const DARYL_BUCKETS: ReadonlyArray<{
  key: DarylBucketKey;
  handoff: Exclude<DarylHandoffState, "none">;
  title: string;
  hint: string;
}> = [
  {
    key: "to_quote",
    handoff: "handed_to_daryl",
    title: "To quote",
    hint: "Ali has handed these over. Daryl owns the follow-up, so nobody else chases.",
  },
  {
    key: "quoted",
    handoff: "quoted_by_sales",
    title: "Quoted — waiting on them",
    hint: "Quote sent. Chase if the follow-up date has passed.",
  },
  {
    key: "ordered",
    handoff: "order_placed",
    title: "Ordered — awaiting payment",
    hint: "Order placed but not yet paid.",
  },
  {
    key: "to_dispatch",
    handoff: "paid",
    title: "Paid — to dispatch",
    hint: "Money in. Needs to go out the door.",
  },
  {
    key: "fulfilled",
    handoff: "fulfilled",
    title: "Done — dispatched",
    hint: "Finished. Kept here for reference.",
  },
];

/** The next step Daryl can take from a given handoff state. */
export const DARYL_NEXT_STEP: Partial<
  Record<
    Exclude<DarylHandoffState, "none">,
    { to: DarylHandoffState; label: string; stage: "Quoted" | null }
  >
> = {
  handed_to_daryl: { to: "quoted_by_sales", label: "Mark quote sent", stage: "Quoted" },
  quoted_by_sales: { to: "order_placed", label: "Mark order placed", stage: null },
  order_placed: { to: "paid", label: "Mark paid", stage: null },
  paid: { to: "fulfilled", label: "Mark dispatched", stage: null },
};

const FOLLOW_UP_DAYS_AFTER_QUOTE = 3;

/**
 * What to save on the outreach row for a step. A sent quote books its chase. Every
 * later step means the quote was accepted, so that chase is cleared: the database
 * function only clears a date when the action is "follow_up_set".
 */
export function darylOutreachUpdate(
  next: DarylHandoffState,
  currentStatus: OutreachStatus | null,
  nowMs: number
): { action: "status_changed" | "follow_up_set"; status: OutreachStatus; followUpAt: string | null } {
  if (next === "quoted_by_sales") {
    return {
      action: "status_changed",
      status: "follow_up",
      followUpAt: new Date(nowMs + FOLLOW_UP_DAYS_AFTER_QUOTE * 86_400_000).toISOString(),
    };
  }
  const status = !currentStatus || currentStatus === "follow_up" ? "interested" : currentStatus;
  return { action: "follow_up_set", status, followUpAt: null };
}

/** Keep only rows with a live product handoff, parsed once. */
export function selectDarylRows<T extends DarylQueueInput>(rows: readonly T[]): DarylQueueRow<T>[] {
  const out: DarylQueueRow<T>[] = [];
  for (const row of rows) {
    const meta = parseSalesMetaFromNote(row.latest_note, row.outreach_status);
    if (meta.darylHandoff === "none") continue;
    out.push({ ...row, meta, handoff: meta.darylHandoff });
  }
  return out;
}

/** Oldest follow-up first; rows with no date go after dated ones; then by name. */
export function compareDarylRows(a: DarylQueueInput, b: DarylQueueInput): number {
  const at = a.next_follow_up_at ? Date.parse(a.next_follow_up_at) : Number.POSITIVE_INFINITY;
  const bt = b.next_follow_up_at ? Date.parse(b.next_follow_up_at) : Number.POSITIVE_INFINITY;
  if (at !== bt) return at < bt ? -1 : 1;
  return a.business_name.localeCompare(b.business_name, "en-AU");
}

export function bucketDarylRows<T extends DarylQueueInput>(
  rows: readonly DarylQueueRow<T>[]
): Record<DarylBucketKey, DarylQueueRow<T>[]> {
  const buckets: Record<DarylBucketKey, DarylQueueRow<T>[]> = {
    to_quote: [],
    quoted: [],
    ordered: [],
    to_dispatch: [],
    fulfilled: [],
  };
  for (const row of rows) {
    const bucket = DARYL_BUCKETS.find((b) => b.handoff === row.handoff);
    if (bucket) buckets[bucket.key].push(row);
  }
  for (const key of Object.keys(buckets) as DarylBucketKey[]) {
    buckets[key].sort(compareDarylRows);
  }
  return buckets;
}

export function isFollowUpOverdue(nextFollowUpAt: string | null, now: number = Date.now()): boolean {
  if (!nextFollowUpAt) return false;
  const t = Date.parse(nextFollowUpAt);
  return Number.isFinite(t) && t <= now;
}
