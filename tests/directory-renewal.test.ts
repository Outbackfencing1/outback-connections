import { describe, expect, it } from "vitest";
import {
  RENEW_DAYS,
  afterRefresh,
  checkedListingUpdate,
  directoryCheckNote,
  expiryLine,
  isDirectoryCheckNote,
  isUnconfirmed,
  nameKey,
  pageWithin,
  parseExpiringView,
  renewalBlocker,
  sourceKey,
  type RenewableRow,
} from "@/lib/directory-renewal";

const NOW = new Date("2026-12-22T00:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

const row = (extra: Partial<RenewableRow> = {}): RenewableRow => ({
  data_source: "scraped",
  source_platform: "yellow_pages",
  user_id: null,
  status: "active",
  under_review: false,
  flag_count: 0,
  canonical_listing_id: null,
  business: { claim_status: "unclaimed", status: "active" },
  ...extra,
});

describe("lib/directory-renewal", () => {
  it("lets staff renew an unclaimed entry, showing or already lapsed", () => {
    expect(renewalBlocker(row())).toBeNull();
    expect(renewalBlocker(row({ status: "expired" }))).toBeNull();
    expect(renewalBlocker(row({ under_review: null, flag_count: null }))).toBeNull();
  });

  it("never renews an entry that is owned, claimed, flagged, removed or duplicated", () => {
    const blocked: Partial<RenewableRow>[] = [
      { data_source: "manual" },
      { user_id: "someone" },
      { source_platform: "adzuna" },
      { status: "removed" },
      { status: "closed" },
      { under_review: true },
      { flag_count: 1 },
      { canonical_listing_id: "other" },
      { business: null },
      { business: { claim_status: "unclaimed", status: "hidden" } },
      { business: { claim_status: "claimed", status: "active" } },
      { business: { claim_status: "trusted", status: "active" } },
      { outreach_status: "do_not_contact" },
      { outreach_status: "invalid_duplicate" },
    ];
    for (const extra of blocked) {
      expect(renewalBlocker(row(extra)), JSON.stringify(extra)).not.toBeNull();
    }
  });

  it("keeps a checked entry up for the set number of days and keeps its other details", () => {
    const update = checkedListingUpdate("trading", { suburb: "Orange" }, NOW);
    expect(update.status).toBe("active");
    expect(update.expires_at).toBe(new Date(NOW.getTime() + RENEW_DAYS * DAY).toISOString());
    expect(update.metadata).toEqual({
      suburb: "Orange",
      last_checked_at: NOW.toISOString(),
      last_check_result: "trading",
    });
  });

  it("does not extend or take down an entry nobody could confirm", () => {
    const update = checkedListingUpdate("not_found", null, NOW);
    expect(Object.keys(update)).toEqual(["metadata"]);
  });

  it("says when an entry drops off in plain words", () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
    expect(expiryLine(at(2 * DAY + 1), NOW)).toBe("Drops off in 2 days");
    expect(expiryLine(at(DAY), NOW)).toBe("Drops off in 1 day");
    expect(expiryLine(at(1000), NOW)).toBe("Drops off within a day");
    expect(expiryLine(at(-1000), NOW)).toBe("Dropped off today");
    expect(expiryLine(at(-5 * DAY), NOW)).toBe("Dropped off 5 days ago");
    expect(expiryLine("not a date", NOW)).toBe("Expiry date unknown");
  });

  it("keeps the later date when an import or re-add refreshes a checked entry", () => {
    const checked = { last_check_result: "trading", last_checked_at: NOW.toISOString() };
    const short = new Date(NOW.getTime() + 45 * DAY).toISOString();
    const long = new Date(NOW.getTime() + 300 * DAY).toISOString();
    expect(afterRefresh(checked, short)).toEqual({
      expires_at: new Date(NOW.getTime() + RENEW_DAYS * DAY).toISOString(),
    });
    expect(afterRefresh(checked, long)).toBeNull();
    expect(afterRefresh({}, short)).toBeNull();
    expect(afterRefresh({ last_check_result: "trading" }, short)).toBeNull();
  });

  it("clears \"couldn't confirm\" once someone has seen the business again", () => {
    const meta = { suburb: "Orange", last_check_result: "not_found" };
    expect(isUnconfirmed(meta)).toBe(true);
    expect(afterRefresh(meta, NOW.toISOString())).toEqual({ metadata: { suburb: "Orange" } });
  });

  it("tells directory checks apart from real outreach", () => {
    expect(isDirectoryCheckNote(directoryCheckNote("still trading."))).toBe(true);
    expect(isDirectoryCheckNote("Rang, left a message")).toBe(false);
    expect(isDirectoryCheckNote(null)).toBe(false);
  });

  it("treats yellow_pages and web as the same source, as the import does", () => {
    expect(sourceKey("yellow_pages", "abc")).toBe(sourceKey("web", "abc"));
    expect(sourceKey("web", "abc")).not.toBe(sourceKey("facebook", "abc"));
    expect(sourceKey("web", "abc")).not.toBe(sourceKey("web", "abd"));
  });

  it("knows a business by its name and postcode, however it's written", () => {
    expect(nameKey("Smith & Sons Fencing", "2800")).toBe(nameKey("SMITH AND SONS - Fencing.", "2800"));
    expect(nameKey("Smith Fencing", "2800")).not.toBe(nameKey("Smith Fencing", "2795"));
    expect(nameKey("***", "2800")).toBeNull();
    expect(nameKey("Smith Fencing", null)).toBeNull();
  });

  it("falls back to the expiring-soon list for an unknown view", () => {
    expect(parseExpiringView("dropped")).toBe("dropped");
    expect(parseExpiringView("nope")).toBe("soon");
    expect(parseExpiringView(null)).toBe("soon");
  });

  it("reaches every page of the list, and never one past the end", () => {
    expect(pageWithin("2", 26)).toBe(2);
    expect(pageWithin("2", 25)).toBe(1);
    expect(pageWithin("99", 132)).toBe(6);
    expect(pageWithin("3", 0)).toBe(1);
    for (const raw of [null, undefined, "", "0", "-4", "abc"]) expect(pageWithin(raw, 132)).toBe(1);
  });
});
