import { describe, expect, it } from "vitest";
import { isAliProfile } from "@/lib/hub-growth-queue";

describe("isAliProfile", () => {
  it("matches Ali by her own name", () => {
    expect(isAliProfile({ display_name: "Ali" })).toBe(true);
    expect(isAliProfile({ display_name: "Ali Smith" })).toBe(true);
    expect(isAliProfile({ display_name: null, trading_name: "ali" })).toBe(true);
  });

  it("does not treat other staff or look-alike names as Ali", () => {
    expect(isAliProfile({ display_name: "Daryl" })).toBe(false);
    expect(isAliProfile({ display_name: "Natalie" })).toBe(false);
    expect(isAliProfile({ display_name: "Kalinda", trading_name: "Alison Fencing" })).toBe(false);
    expect(isAliProfile({})).toBe(false);
  });
});
