// Private contacts, honest labels and the expiring listings page on a built
// app (LOCAL ONLY, made-up businesses from server.mjs).
import { expect, test, type Page } from "@playwright/test";
import { CLAIM, PRIVATE, UNCLAIMED_BIZ, UNCLAIMED_BIZ_AFTER, sessionCookie } from "./server.mjs";

const SHOTS = process.env.CARD_SHOTS_DIR;
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:54421";

const signIn = (page: Page, who: "member" | "staff" | "admin") =>
  page.context().addCookies([{ ...sessionCookie(who, SUPABASE), domain: "localhost", path: "/" }]);
const phone = (page: Page) => page.setViewportSize({ width: 390, height: 844 });
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const PUBLIC_PAGES = [
  "/services/fencing-contractor",
  "/services/fencing-contractor?postcode=2546",
  "/services/listing/fixture-1",
  "/profiles",
  `/profile/${UNCLAIMED_BIZ}`,
  `/profile/${UNCLAIMED_BIZ_AFTER}`,
];

for (const who of [null, "member"] as const) {
  for (const path of PUBLIC_PAGES) {
    test(`${who ?? "visitor"} never gets an unclaimed contact on ${path}`, async ({ page }) => {
      if (who) await signIn(page, who);
      await phone(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      // The whole response, so page data and search-engine data count too.
      const html = (await page.content()) + ((await res?.text()) ?? "");
      expect(html.replace(/[^\d]/g, "")).not.toContain(PRIVATE.phone.replace(/\D/g, ""));
      expect(html).not.toContain(PRIVATE.email);
      const text = await page.locator("body").innerText();
      expect(text).not.toMatch(/available now|verified member|outback verified/i);
      expect(text).toMatch(/fencing/i);
      expect(text).not.toMatch(/contact direct by phone/i);
      expect(text).not.toMatch(/unclaimed/i);
      if (path === "/profiles") {
        // Two entries say "claimed" and hold the same ABN. Only one has an
        // owner, so only that one shows the ABN and its phone. Nobody looked
        // the ABN up, so it isn't "checked".
        expect(text).toContain("Ownerless Fixture Fencing");
        expect(text).toContain("Owned Fixture Fencing");
        expect(text).toMatch(/\b1 claimed by the owner/i);
        expect(text.match(/ABN on file/gi)).toHaveLength(1);
        expect(text).not.toMatch(/ABN checked/i);
        expect(html.replace(/[^\d]/g, "")).toContain("0400555666");
      }
      if (path.startsWith("/profile/")) {
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("Found Online Fixture Fencing");
        expect(text).toMatch(/not confirmed yet/i);
        await expect(page.getByRole("heading", { name: "Listed from public information. Is this you?" })).toHaveCount(1);
      }
      expect(await sideways(page), "page scrolls sideways").toBeLessThanOrEqual(0);
      if (SHOTS && !who) await page.screenshot({ path: `${SHOTS}/trust${path.replace(/\W+/g, "-")}.png`, fullPage: true });
    });
  }
}

test("only staff can open the expiring listings page", async ({ page }) => {
  await signIn(page, "member");
  await page.goto("/dashboard/admin/expiring");
  await expect(page.getByText("Still trading")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("staff check expiring listings on a phone", async ({ page }) => {
  await signIn(page, "staff");
  await phone(page);
  await page.goto("/dashboard/admin/expiring");
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  // Asked not to be contacted: not listed at all. Not interested: no Call button.
  // Nor is the same business found on another site.
  await expect(page.getByText(/Asked to be removed/i)).toHaveCount(0);
  await expect(page.getByText("Not Interested Fencing")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Call / })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Open the source" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Search for it" })).toBeVisible();
  expect(await sideways(page), "page scrolls sideways").toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/expiring.png`, fullPage: true });

  const main = page.locator("main");
  for (const b of await main.getByRole("button").all()) {
    expect((await b.boundingBox())?.height ?? 0, "button too small to tap").toBeGreaterThanOrEqual(44);
  }

  const save = main.getByRole("button", { name: /ticked|Tick the ones/ });
  await expect(save).toBeDisabled();
  await page.getByRole("checkbox").first().check();
  await expect(save).toHaveText("Keep 1 ticked listing up");
  await save.click();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(page.getByRole("status").filter({ hasText: "1 kept up until" })).toBeVisible();

  await main.getByRole("button", { name: "Couldn't confirm" }).first().click();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await page.getByRole("checkbox").check();
  await save.click();
  // The last save empties the list; its result must still be on screen.
  await expect(page.getByText("Nothing to check here.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1 kept up until" })).toBeVisible();
  // These stay listed after a save, so page 2 is the only way to the rest.
  await page.getByRole("link", { name: "Couldn't confirm (27)" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(25);
  await page.getByRole("checkbox").first().check();
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByText("Showing 26 to 27 of 27.")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(save).toBeDisabled();
  expect(await sideways(page), "page scrolls sideways").toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/expiring-page-2.png`, fullPage: true });
  await page.getByRole("checkbox").first().check();
  await page.getByRole("checkbox").last().check();
  await save.click();
  // Saving everything on the last page falls back to the page before it.
  await expect(page.getByText("Showing 1 to 25 of 25.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "2 kept up until" })).toBeVisible();
  await page.getByRole("link", { name: "Already dropped off (1)" }).click();
  await expect(page.getByText("Lapsed Fixture Fencing")).toBeVisible();
});

test("a claimant can't write their own proof", async ({ page }) => {
  await signIn(page, "admin");
  await phone(page);
  const res = await page.goto("/dashboard/admin/claims");
  expect(res?.status()).toBe(200);
  const text = await page.locator("main").innerText();
  expect(text).toContain("Being Claimed Fixture Fencing");
  expect(text).toContain(`${CLAIM.realEmail} (confirmed)`);
  expect(text).toContain(CLAIM.phoneOnFile);
  expect(text).toMatch(/ring the listed number/i);
  const html = await page.content();
  expect(html).not.toContain(CLAIM.forgedEmail);
  expect(html).not.toContain(CLAIM.forgedReason);
  expect(html).not.toContain("FORGED PTY LTD");
  expect(text).not.toMatch(/same as the number on file/i);
  expect(await sideways(page), "page scrolls sideways").toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/claims.png`, fullPage: true });
});
