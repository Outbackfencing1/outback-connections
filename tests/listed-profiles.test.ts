import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkFix } from "@/lib/fix-request";
import { expiryText, NO_END_DATE, staysUp } from "@/lib/listing-expiry";
import { contactLinks, couldBeTheirOwnSite, phoneOnPage, plainPhone, showPhone } from "@/lib/published-contact";
import { isPublicAddress, publicLookup } from "@/lib/published-contact-check";
import { due, type Candidate } from "@/lib/published-contact-store";

describe("no end date", () => {
  it("is never shown to anyone, and real ads keep theirs", () => {
    expect(staysUp(NO_END_DATE)).toBe(true);
    expect(staysUp("2099-12-31 00:00:00+00")).toBe(true);
    expect(expiryText(NO_END_DATE)).toBeNull();
    expect(staysUp("2027-10-17T00:00:00Z")).toBe(false);
    expect(expiryText("2027-03-28T01:00:00Z")).toBe("Expires 28/03/2027");
  });
});

describe("is the number on their own website?", () => {
  it("reads numbers however they're typed", () => {
    for (const p of ["0491 570 006", "+61 491 570 006", "+61 (0)491 570 006", "61491570006", "0491-570-006"]) expect(plainPhone(p)).toBe("0491570006");
    expect(plainPhone("02 6362 5566")).toBe("0263625566");
    expect(plainPhone("1300 545 767")).toBe("1300545767");
    expect(plainPhone("12345")).toBeNull();
    expect(plainPhone("2026122500")).toBeNull();
    expect([showPhone("0491570006"), showPhone("0263625566"), showPhone("1300545767")]).toEqual(["0491 570 006", "02 6362 5566", "1300 545 767"]);
  });
  it.each([
    ["a tel link", `<a href="tel:+61491570006">Ring us</a>`],
    ["plain words", `<p>Call Bill on 0491 570 006 today</p>`],
    ["split over spans", `<span>0491</span><span> 570 006</span>`],
    ["with an entity", `Mob: 0491&nbsp;570&nbsp;006`],
    ["next to another number", `<td>Ph 02 5550 0000   0491 570 006</td>`],
  ])("finds it as %s", (_, html) => expect(phoneOnPage(html, "0491570006")).toBe(true));
  it.each([
    ["another number", `<a href="tel:0491570156">Ring</a>`],
    ["inside a longer number", `<p>ABN 10491570006123</p>`],
    ["only in a script", `<script>var a="0491570006"</script>`],
    ["only in a comment", `<!-- 0491 570 006 -->`],
    ["two table cells that happen to join up", `<td>0491</td><td>570006</td>`],
  ])("isn't fooled by %s", (_, html) => expect(phoneOnPage(html, "0491570006")).toBe(false));
  it("only looks at sites that could be theirs", () => {
    expect(couldBeTheirOwnSite("https://www.example-fencing.com.au/")).toBe(true);
    for (const u of [
      "https://www.facebook.com/x", "https://www.google.com/search?q=x", "https://www.truelocal.com.au/x", "https://concreteposts.com.au/acp-fencing-contractors/",
      "https://www.snowymonaro.nsw.gov.au/list.pdf", "javascript:alert(1)", "", null,
    ]) expect(couldBeTheirOwnSite(u)).toBe(false);
  });
  it("follows contact pages on the same site only, three at most", () => {
    const html = `<a href="/about">a</a><a href="/contact-us?x=1">c</a><a href="https://other.example/contact">o</a><a href="/contact.pdf">p</a><a href="/gallery">g</a>`;
    expect(contactLinks(html, "https://www.f.example/")).toEqual(["https://www.f.example/contact-us", "https://www.f.example/about"]);
  });
  it("never opens a private address", () => {
    for (const ip of ["127.0.0.1", "10.0.0.8", "169.254.169.254", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1", "x"]) expect(isPublicAddress(ip)).toBe(false);
    expect(isPublicAddress("203.10.1.1")).toBe(true);
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
  });

  it("connects only to the address it checked, and refuses a private one", async () => {
    const error = await new Promise((done) => publicLookup("localhost", { all: true }, (e) => done(e)));
    expect(String(error)).toMatch(/not a public address/);
  });
  it("tries a website that didn't answer again after a day, never one they took off", () => {
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const row = (result: string, h: number, removed_at: string | null = null) => ({ checked: { result, checked_at: at(h), removed_at } }) as unknown as Candidate;
    expect(due({ checked: null } as unknown as Candidate)).toBe(true);
    expect(due(row("no_answer", 2))).toBe(false);
    expect(due(row("no_answer", 30))).toBe(true);
    expect(due(row("no_answer", 30, at(1)))).toBe(false);
    expect(due(row("not_found", 300))).toBe(false);
  });
});

describe("fix or remove a page", () => {
  it("needs one tap to take a page down, and words to fix one", () => {
    expect(checkFix({ kind: "take_down" })).toEqual({ ok: true, value: { kind: "take_down", message: null, reply_to: null } });
    expect(checkFix({ kind: "fix" }).ok).toBe(false);
    expect(checkFix({ kind: "fix", message: "Wrong town" }).ok).toBe(true);
    expect(checkFix({ kind: "delete everything" }).ok).toBe(false);
    expect(checkFix({ kind: "fix", message: "x".repeat(1001) }).ok).toBe(false);
  });
});
