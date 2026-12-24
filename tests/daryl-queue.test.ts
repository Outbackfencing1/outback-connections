import { expect, test } from "vitest";
import {
  bucketDarylRows,
  compareDarylRows,
  darylOutreachUpdate,
  isFollowUpOverdue,
  selectDarylRows,
  type DarylQueueInput,
} from "../lib/daryl-queue";

function row(over: Partial<DarylQueueInput> & { business_id: string }): DarylQueueInput {
  return {
    outreach_status: "interested",
    latest_note: null,
    next_follow_up_at: null,
    last_contacted_at: null,
    business_name: over.business_id,
    ...over,
  };
}

test("selectDarylRows keeps only rows with a product handoff", () => {
  const rows = [
    row({ business_id: "a", latest_note: "[Hub Meta: handoff=handed_to_daryl] hello" }),
    row({ business_id: "b", latest_note: "[Hub Meta: stage=Interested] just a claim chat" }),
    row({ business_id: "c", latest_note: null }),
  ];
  const picked = selectDarylRows(rows);
  expect(picked.map((r) => r.business_id)).toEqual(["a"]);
  expect(picked[0].handoff).toBe("handed_to_daryl");
});

test("a claimed profile is never treated as a sale", () => {
  const picked = selectDarylRows([
    row({ business_id: "j", outreach_status: "joined", latest_note: "[Hub Meta: stage=Profile claimed]" }),
  ]);
  expect(picked.length).toBe(0);
});

test("bucketDarylRows groups by handoff state and sorts by follow-up date", () => {
  const rows = selectDarylRows([
    row({ business_id: "late", latest_note: "[Hub Meta: handoff=handed_to_daryl]", next_follow_up_at: "2026-12-20T00:00:00Z" }),
    row({ business_id: "soon", latest_note: "[Hub Meta: handoff=handed_to_daryl]", next_follow_up_at: "2026-12-12T00:00:00Z" }),
    row({ business_id: "undated", latest_note: "[Hub Meta: handoff=handed_to_daryl]" }),
    row({ business_id: "q", latest_note: "[Hub Meta: handoff=quoted_by_sales]" }),
    row({ business_id: "o", latest_note: "[Hub Meta: handoff=order_placed]" }),
    row({ business_id: "p", latest_note: "[Hub Meta: handoff=paid]" }),
    row({ business_id: "f", latest_note: "[Hub Meta: handoff=fulfilled]" }),
  ]);
  const buckets = bucketDarylRows(rows);
  expect(buckets.to_quote.map((r) => r.business_id)).toEqual(["soon", "late", "undated"]);
  expect(buckets.quoted.map((r) => r.business_id)).toEqual(["q"]);
  expect(buckets.ordered.map((r) => r.business_id)).toEqual(["o"]);
  expect(buckets.to_dispatch.map((r) => r.business_id)).toEqual(["p"]);
  expect(buckets.fulfilled.map((r) => r.business_id)).toEqual(["f"]);
});

test("compareDarylRows falls back to name when dates tie", () => {
  const a = row({ business_id: "1", business_name: "Alpha" });
  const b = row({ business_id: "2", business_name: "Beta" });
  expect(compareDarylRows(a, b) < 0).toBeTruthy();
});

test("isFollowUpOverdue", () => {
  const now = Date.parse("2026-12-11T00:00:00Z");
  expect(isFollowUpOverdue(null, now)).toBe(false);
  expect(isFollowUpOverdue("2026-12-10T00:00:00Z", now)).toBe(true);
  expect(isFollowUpOverdue("2026-12-12T00:00:00Z", now)).toBe(false);
  expect(isFollowUpOverdue("not a date", now)).toBe(false);
});

test("a sent quote books its chase; every later step clears it", () => {
  const now = Date.parse("2026-12-11T00:00:00Z");
  expect(darylOutreachUpdate("quoted_by_sales", "interested", now)).toEqual({
    action: "status_changed",
    status: "follow_up",
    followUpAt: "2026-12-14T00:00:00.000Z",
  });
  for (const next of ["order_placed", "paid", "fulfilled"] as const) {
    expect(darylOutreachUpdate(next, "follow_up", now)).toEqual({
      action: "follow_up_set",
      status: "interested",
      followUpAt: null,
    });
  }
  expect(darylOutreachUpdate("paid", "joined", now).status).toBe("joined");
});
