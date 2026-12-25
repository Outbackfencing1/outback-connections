import { describe, expect, it } from "vitest";
import { expiryText, NO_END_DATE, staysUp } from "@/lib/listing-expiry";

describe("no end date", () => {
  it("is never shown to anyone, and real ads keep theirs", () => {
    expect(staysUp(NO_END_DATE)).toBe(true);
    expect(staysUp("2099-12-31 00:00:00+00")).toBe(true);
    expect(expiryText(NO_END_DATE)).toBeNull();
    expect(staysUp("2027-10-17T00:00:00Z")).toBe(false);
    expect(expiryText("2027-03-28T01:00:00Z")).toBe("Expires 28/03/2027");
    expect(expiryText("2026-12-01T01:00:00Z", true)).toBe("Expired 01/12/2026");
  });
});
