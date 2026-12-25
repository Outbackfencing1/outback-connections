import { describe, expect, it } from "vitest";
import { headStartKm, orderCards, rankFencers, type MatchCandidate } from "@/lib/fencers";
import { SAMPLE_FENCERS, sampleCalendar } from "@/lib/sample-fencers";
import { addDays, checkDays, EDIT_WEEKS, FRESH_DAYS, freeLine, mondayOf, nextFreeWeek, weeksFrom, weeksUntilFree } from "@/lib/work-calendar";

const FRI = "2026-12-25"; // a Friday
const NOW = new Date("2026-12-25T02:00:00Z");
const week = (monday: string) => Array.from({ length: 5 }, (_, i) => addDays(monday, i));
const calendar = (booked_days: string[], daysAgo = 0) => ({ booked_days, updated_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString() });

describe("weeks", () => {
  it("runs Monday to Sunday and across a new year", () => {
    expect(mondayOf(FRI)).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    const [now, next] = weeksFrom(FRI, ["2026-12-29"], 2);
    expect(now.days.map((d) => d.past)).toEqual([true, true, true, true, false, false, false]);
    expect(next.label).toBe("28 December to 3 January");
    expect(next.days[1]).toEqual({ day: "2026-12-29", date: 29, booked: true, past: false });
    expect(weeksFrom("2027-01-12", [], 1)[0].label).toBe("11 to 17 January");
  });
  it("isn't thrown by daylight saving ending", () => {
    expect(weeksFrom("2027-04-02", [], 2).flatMap((w) => w.days.map((d) => d.day)).at(-1)).toBe("2027-04-11");
  });
});

describe("next free", () => {
  it("needs three weekdays, so the tail of a week doesn't count", () => {
    expect(nextFreeWeek(FRI, [])).toEqual({ monday: "2026-12-28", weeksAway: 1 });
    expect(nextFreeWeek("2026-12-23", [])).toEqual({ monday: "2026-12-21", weeksAway: 0 });
    expect(nextFreeWeek(FRI, week("2026-12-28"))?.monday).toBe("2027-01-04");
    // Two days booked still leaves a week worth ringing about.
    expect(nextFreeWeek(FRI, ["2026-12-28", "2026-12-29"])?.monday).toBe("2026-12-28");
  });
  it("says what they told us, and when", () => {
    expect(freeLine(calendar(week("2026-12-28")), FRI, NOW)).toEqual({
      fresh: true,
      headline: "Next free: week of 4 January",
      detail: "From their own calendar, updated 25 December.",
    });
    const full = Array.from({ length: EDIT_WEEKS }, (_, i) => week(addDays("2026-12-21", i * 7))).flat();
    expect(freeLine(calendar(full), FRI, NOW)?.headline).toBe("Booked for the next three months");
  });
  it("never guesses: nothing said shows nothing, and old news says it's old", () => {
    expect(freeLine(null, FRI, NOW)).toBeNull();
    const old = freeLine(calendar([], FRESH_DAYS + 1), FRI, NOW)!;
    expect(old).toEqual({ fresh: false, headline: "Ask when they're free", detail: "They last updated their calendar on 24 November." });
    expect(weeksUntilFree(calendar([], FRESH_DAYS + 1), FRI, NOW)).toBeUndefined();
    expect(weeksUntilFree(null, FRI, NOW)).toBeUndefined();
  });
});

describe("what can be saved", () => {
  it("takes a day, a week or nothing", () => {
    expect(checkDays([], FRI)).toEqual([]);
    expect(checkDays([FRI, FRI], FRI)).toEqual([FRI]);
  });
  it.each([[["2026-12-20"]], [["2028-01-01"]], [["tomorrow"]], [["2026-13-45"]], [Array(15).fill(FRI)], ["2026-12-25"], [[null]]])("refuses %j", (days) => {
    expect(checkDays(days, FRI)).toBeNull();
  });
});

describe("who a farmer sees first", () => {
  const base = { jobs_done: 0, last_active_on: null };
  it("moves people with room up, booked out down, and leaves the rest alone", () => {
    expect(headStartKm({ ...base, free_in_weeks: 1 }, FRI)).toBe(20);
    expect(headStartKm({ ...base, free_in_weeks: 5 }, FRI)).toBe(0);
    expect(headStartKm({ ...base, free_in_weeks: EDIT_WEEKS }, FRI)).toBe(-40);
    expect(headStartKm(base, FRI)).toBe(0);
  });
  it("puts a free fencer ahead of a booked one the same distance away", () => {
    const f = (listing_id: string, free_in_weeks?: number): MatchCandidate => ({
      listing_id, confirmed: true, skills: [], base_postcode: "2800", travel_km: 100, unanswered: 0, ...base, free_in_weeks,
    });
    const order = rankFencers({ skill: null, postcode: "2800" }, [f("a", 13), f("b"), f("c", 0)], FRI).map((m) => m.fencer.listing_id);
    expect(order).toEqual(["c", "b", "a"]);
  });
  it("orders the cards the same way", () => {
    const today = new Date().toISOString().slice(0, 10);
    const pair = [SAMPLE_FENCERS[0], SAMPLE_FENCERS[2]].map((c) => ({ ...c, base_postcode: "2800", jobs_done: 0, last_active_on: "2026-01-01" }));
    const free = { ...pair[1], calendar: { booked_days: [], updated_at: new Date().toISOString() } };
    expect(orderCards([pair[0], free], "2800", today, false).cards[0].listing_id).toBe(free.listing_id);
  });
  it("has a sample worth looking at", () => {
    expect(nextFreeWeek(FRI, sampleCalendar(FRI).booked_days)?.weeksAway).toBe(2);
  });
});
