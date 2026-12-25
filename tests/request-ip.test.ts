import { describe, expect, it } from "vitest";
import { clientIpFromHeaders, inetSafeIp } from "@/lib/request-ip";

// The rate limiter stores the IP in an inet column: anything Postgres can't
// cast must become null, or the insert fails and the farmer's post is lost.
describe("inetSafeIp", () => {
  it.each([
    ["1.2.3.4", "1.2.3.4"],
    ["  1.2.3.4  ", "1.2.3.4"],
    ["2001:db8::1", "2001:db8::1"],
    ["::ffff:1.2.3.4", "::ffff:1.2.3.4"],
  ])("keeps %s", (raw, want) => {
    expect(inetSafeIp(raw)).toBe(want);
  });

  it.each(["", "unknown", "fe80::1%eth0", "[2001:db8::1]", "1.2.3.4:5678", "999.1.1.1", "1.2.3"])(
    "drops %s",
    (raw) => {
      expect(inetSafeIp(raw)).toBeNull();
    }
  );

  it("drops null and undefined", () => {
    expect(inetSafeIp(null)).toBeNull();
    expect(inetSafeIp(undefined)).toBeNull();
  });
});

describe("clientIpFromHeaders", () => {
  const h = (m: Record<string, string>) => ({ get: (k: string) => m[k.toLowerCase()] ?? null });

  it("takes the first x-forwarded-for hop", () => {
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip when x-forwarded-for is missing or empty", () => {
    expect(clientIpFromHeaders(h({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "", "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
  });

  it("returns null for a bad first hop rather than a value inet would reject", () => {
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "1.2.3.4:5678, 5.6.7.8" }))).toBeNull();
    expect(clientIpFromHeaders(h({}))).toBeNull();
  });
});
