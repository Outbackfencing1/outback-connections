// A page we made for a business, how a farmer reaches it, how the business
// fixes or removes it, and the booked or free calendar once someone runs it.
// LOCAL ONLY, on a pretend database. PROFILE_SHOTS_DIR=<folder> saves pictures.
import { expect, test, type Page } from "@playwright/test";
import { sessionCookie } from "./server.mjs";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const APP = process.env.LOCAL_APP_URL ?? "http://localhost:3300";
const PRACTICE = process.env.PRACTICE_APP_URL ?? "http://localhost:3301";
const SHOTS = process.env.PROFILE_SHOTS_DIR;
const listing = (n: number) => `f0000000-0000-4000-8000-00000000000${n}`;
const business = (n: number) => `b0000000-0000-4000-8000-0000000000f${n}`;
const OWNED = "c0000000-0000-4000-8000-000000000007";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, extraHTTPHeaders: { "x-forwarded-for": "203.0.113.77" } });

type Row = Record<string, unknown>;
const db = async (): Promise<Record<string, Row[]>> => (await (await fetch(`${FAKE}/__state`)).json()).db;
const tell = (path: string, body: object) => fetch(`${FAKE}/${path}`, { method: "POST", body: JSON.stringify(body) });
const noSideways = async (page: Page) => {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
      .map((e) => `${e.tagName}.${e.className} "${(e.textContent ?? "").slice(0, 40)}" ${Math.round(e.getBoundingClientRect().right)}`.slice(0, 200))
      .slice(0, 6)
  );
  expect(w[0], `page scrolls sideways: ${wide.join(" | ")}`).toBeLessThanOrEqual(w[1]);
};
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  const main = (await page.locator("main").first().boundingBox())!;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, clip: { x: 0, y: 0, width: 390, height: main.y + main.height } });
};

test.beforeAll(async () => {
  await fetch(`${FAKE}/__reset`);
});

test("a page we made: what we know, a way to reach them, and nothing that looks like a scam", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-2");
  await expect(page.getByText("Test Fencing Two is a fencing contractor in Molong, NSW 2866.")).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/unclaimed|claim (it )?free|expires|not confirmed|not yet checked|service offering|available now/i);
  expect(await page.content()).not.toMatch(/surrounding regional properties/);
  // The number we hold isn't one they publish, so it isn't anywhere in the page.
  expect((await page.content()).replace(/[^\d]/g, "")).not.toContain("491570156");
  await noSideways(page);
});

test("Get a quote asks that fencer first, and the farmer can text them", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-4");
  await page.getByRole("link", { name: "Get a quote", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Get a quote from Test Fencing Four");
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("In the next month").check();
  await page.getByRole("button", { name: "Next: text them" }).click();
  await expect(page).toHaveURL(/\/j\/[A-Za-z0-9]{12}$/);
  // Cowra is the furthest of the four, and still first because they asked for it.
  expect((await page.locator("li h2").allInnerTexts())[0]).toContain("Test Fencing Four");
  expect((await db()).fencing_job_matches.map((m) => m.listing_id)[0]).toBe(listing(4));
});

test("someone who asked to be left alone can't be reached through their old page", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-5");
  await expect(page.getByRole("link", { name: "Get a quote", exact: true })).toHaveCount(0);
});

test("a number shows only when it's switched on, with where it came from", async ({ page }) => {
  await tell("__add", { table: "published_contacts", row: { business_id: business(2), result: "on_their_site", phone: "0491 570 156", page_url: "https://example.test/contact", checked_at: new Date().toISOString(), shown: false, removed_at: null } });
  await page.goto("/services/listing/test-fencer-2");
  await expect(page.getByRole("link", { name: /^Call/ })).toHaveCount(0);
  await tell("__patch", { table: "published_contacts", match: { business_id: business(2) }, values: { shown: true } });
  await page.reload();
  await expect(page.getByRole("link", { name: "Call 0491 570 156" })).toHaveAttribute("href", "tel:0491570156");
  await expect(page.getByRole("link", { name: "Text", exact: true })).toHaveAttribute("href", /^sms:0491570156/);
  await expect(page.getByRole("link", { name: "their website", exact: true })).toHaveAttribute("href", "https://example.test/contact");
});

test("the business takes its number off, then its page, with no account", async ({ page }) => {
  const fix = async (what: string) => {
    await page.goto("/services/listing/test-fencer-2");
    await page.getByRole("link", { name: "Fix or remove it" }).click();
    await page.getByLabel(what).check();
    await page.getByRole("button", { name: "Send" }).click();
  };
  await fix("Take my phone number off");
  await expect(page.getByRole("status")).toHaveText("Done. Your number is off the page.");
  await page.goto("/services/listing/test-fencer-2");
  await expect(page.getByRole("link", { name: /^Call/ })).toHaveCount(0);

  await fix("Take my page down");
  await expect(page.getByRole("status")).toHaveText("Done. Your page is off the site.");
  expect((await page.goto("/services/listing/test-fencer-2"))?.status()).toBe(404);
  const now = await db();
  expect(now.listing_fix_requests.map((r) => r.kind)).toEqual(["hide_number", "take_down"]);
  expect(now.published_contacts[0]).toMatchObject({ shown: false });
  expect(now.published_contacts[0].removed_at).toBeTruthy();
  // Off the People list and its own profile page too, not only the listing.
  expect(now.businesses.find((b) => b.id === business(2))!.status).toBe("hidden");
});

test("nobody can take down a page its owner runs, or a district in one go", async ({ page }) => {
  expect((await page.goto("/fix/fixture-7"))?.status()).toBe(404);
  await page.goto("/fix/test-fencer-3");
  await page.getByLabel("Something's wrong on it").check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Tell us what's wrong.")).toBeVisible();
  await page.getByLabel("Anything to tell us?").fill("Wrong town");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.goto("/fix/test-fencer-1");
  await page.getByLabel("Take my page down").check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/That's a few in one day/)).toBeVisible();
  expect((await db()).listings.find((l) => l.id === listing(1))!.status).toBe("active");
});

test("our team sees the request and can put the page back or leave it down", async ({ page, context }) => {
  await page.goto("/dashboard/admin/listed-numbers");
  await expect(page).toHaveURL(/\/signin\?next=/);
  await context.addCookies([{ ...sessionCookie("staff", FAKE), url: APP }]);
  await page.goto("/dashboard/admin/listed-numbers");
  await expect(page.getByText("The page is already hidden.")).toBeVisible();
  await expect(page.getByRole("button", { name: /to everyone/ })).toHaveCount(0);
  await noSideways(page);
  // Newest first: the page, then the number. Both can be put back.
  await page.getByRole("button", { name: "Put it back" }).first().click();
  await expect(page.getByRole("button", { name: "Put it back" })).toHaveCount(1);
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(page.getByRole("button", { name: "Put it back" })).toHaveCount(0);
  const now = await db();
  expect(now.listings.find((l) => l.id === listing(2))!.status).toBe("active");
  expect(now.businesses.find((b) => b.id === business(2))!.status).toBe("active");
  expect(now.published_contacts[0]).toMatchObject({ shown: true, removed_at: null });
});

let link = "";
test("the owner opens their calendar from their page and marks days with a tap", async ({ page, context }) => {
  await page.goto("/services/listing/fixture-7");
  await expect(page.getByLabel("When they're free")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/2099|Expires/);
  await context.addCookies([{ ...sessionCookie("member", FAKE), url: APP }]);
  await page.goto("/services/listing/fixture-7");
  await page.getByRole("link", { name: "Set when I'm booked or free" }).click();
  await expect(page).toHaveURL(/\/c\/[A-Za-z0-9]{12}$/);
  link = new URL(page.url()).pathname;
  await expect(page.getByText("Farmers don't see a calendar yet")).toBeVisible();

  await page.getByRole("button", { name: /^Book the week of/ }).nth(1).click();
  await expect(page.getByText("Saved ✓")).toBeVisible();
  const day = page.getByRole("button", { name: /, free$/ }).last();
  const box = (await day.boundingBox())!;
  expect(Math.min(box.width, box.height), "big enough for a thumb").toBeGreaterThanOrEqual(40);
  await noSideways(page);
  expect(((await db()).work_calendars[0].booked_days as string[]).length).toBe(7);
  // Changed their mind.
  await page.getByRole("button", { name: /^Free the week of/ }).click();
  await expect.poll(async () => ((await db()).work_calendars[0].booked_days as string[]).length).toBe(0);
  await page.getByRole("button", { name: /^Book the week of/ }).nth(1).click();
  await expect.poll(async () => ((await db()).work_calendars[0].booked_days as string[]).length).toBe(7);
});

test("the private link needs no sign-in, and a wrong one opens nothing", async ({ page }) => {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "When are you booked?" })).toBeVisible();
  await expect(page.getByRole("button", { name: /, booked$/ })).toHaveCount(7);
  expect((await page.goto("/c/AAAAAAAAAAAA"))?.status()).toBe(404);
});

test("no signal: the tap is undone and says so", async ({ page, context }) => {
  await page.goto(link);
  await context.setOffline(true);
  await page.getByRole("button", { name: /, free$/ }).first().click();
  await expect(page.getByText(/didn't go through/)).toBeVisible();
  await expect(page.getByRole("button", { name: /, booked$/ })).toHaveCount(7);
  await context.setOffline(false);
});

test("farmers see when they're next free, and after a month we stop repeating it", async ({ page }) => {
  await page.goto("/services/listing/fixture-7");
  const calendar = page.getByLabel("When they're free");
  await expect(calendar.getByText(/^Next free: (this week|week of \d+ \w+)$/)).toBeVisible();
  expect(await page.content()).not.toContain(link.slice(3));
  await tell("__patch", { table: "work_calendars", match: { listing_id: OWNED }, values: { updated_at: new Date(Date.now() - 40 * 86_400_000).toISOString() } });
  await page.reload();
  await expect(calendar.getByText("Ask when they're free")).toBeVisible();
  await expect(page.getByText(/Next free/)).toHaveCount(0);
});

test("the draft: every screen can be tried and nothing is saved", async ({ page }) => {
  const before = JSON.stringify(await db());
  await page.goto(`${PRACTICE}/services/listing/sample-fencer-5`);
  await expect(page.getByRole("link", { name: "Get a quote", exact: true })).toBeVisible();
  await noSideways(page);
  await shot(page, "1-listed-page");
  await page.goto(`${PRACTICE}/services/listing/sample-fencer-6`);
  await expect(page.getByRole("link", { name: "Call 0491 570 110" })).toBeVisible();
  await shot(page, "2-listed-page-with-their-number");
  await page.goto(`${PRACTICE}/services/listing/sample-fencer-2`);
  await expect(page.getByText(/^Next free: week of/)).toBeVisible();
  await noSideways(page);
  await shot(page, "3-claimed-page");
  await page.getByRole("link", { name: "What the owner sees: the calendar" }).click();
  await page.getByRole("button", { name: /, free$/ }).first().click();
  await expect(page.getByText("Saved ✓")).toBeVisible();
  await noSideways(page);
  await shot(page, "4-calendar");
  await page.goto(`${PRACTICE}/fix/sample-fencer-6`);
  await page.getByLabel("Take my page down").check();
  await shot(page, "5-fix-or-remove");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.goto(`${PRACTICE}/post/fencing-job?for=sample-fencer-6`);
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("In the next month").check();
  await page.getByRole("button", { name: "Next: text them" }).click();
  await expect(page.locator("li h2").first()).toContainText("Sample Fencing Parkes");
  await shot(page, "6-text-them");
  const strip = (s: string) => s.replace(/"events":\[.*?\],/, "");
  expect(strip(JSON.stringify(await db()))).toBe(strip(before));
});
