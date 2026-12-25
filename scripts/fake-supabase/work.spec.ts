// Any rural job, end to end on a built app with a pretend database (LOCAL ONLY):
// a farmer after a shearer, businesses with only a landline, the jobs board,
// somebody adding themselves, and a rating nobody can fake. Nothing is sent.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { sessionCookie } from "./server.mjs";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const APP = process.env.LOCAL_APP_URL ?? "http://localhost:3300";
const SHOTS = process.env.PROFILE_SHOTS_DIR;
const id = (n: number) => `f0000000-0000-4000-8000-00000000000${n}`;
const FARMER_IP = "203.0.113.40";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 780 }, extraHTTPHeaders: { "x-forwarded-for": FARMER_IP } });

type Row = Record<string, unknown>;
const db = async (): Promise<Record<string, Row[]>> => (await (await fetch(`${FAKE}/__state`)).json()).db;
const noApps = (page: Page) =>
  page.addInitScript(() => {
    document.addEventListener("click", (e) => {
      if ((e.target as Element | null)?.closest?.('a[href^="sms:"], a[href^="tel:"]')) e.preventDefault();
    });
  });
test.beforeEach(({ page }) => noApps(page));
async function phoneOf(browser: Browser, ip: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: APP, viewport: { width: 390, height: 780 }, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await context.newPage();
  await noApps(page);
  return page;
}
async function look(page: Page, name: string) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0], "page scrolls sideways").toBeLessThanOrEqual(w[1]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/work-${name}.png`, fullPage: true });
}

let farmerPage = "";
test.beforeAll(async () => {
  await fetch(`${FAKE}/__reset`);
});

test("a farmer after a shearer gets one, with the message written", async ({ page }) => {
  await page.goto("/post/work");
  await look(page, "1-what");
  await page.getByRole("button", { name: "Shearing and crutching" }).click();
  await page.getByRole("button", { name: "Show me the best three" }).click();
  await expect(page.getByText("Say what needs doing in a few words.")).toBeVisible();
  await page.getByLabel("What needs doing?").fill("Shear 600 Merino ewes, four-stand shed");
  await page.getByLabel("Postcode of the job").fill("2870");
  await page.getByLabel("In the next month").check();
  await look(page, "2-form");
  await page.getByRole("button", { name: "Show me the best three" }).click();
  await expect(page.getByRole("heading", { name: "The best one for this job" })).toBeVisible();
  farmerPage = new URL(page.url()).pathname;
  const sms = await page.locator('a[href^="sms:"]').getAttribute("href");
  expect(sms).toContain("sms:+61491571266");
  expect(decodeURIComponent(sms!)).toContain("after someone for shearing near Parkes 2870, in the next month. Shear 600 Merino ewes, four-stand shed.");
  await expect(page.getByText("Need the materials too?")).toHaveCount(0);
  await look(page, "3-farmer");
});

test("a business with only a landline: a Call button, and the number is only for the farmer", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-8");
  expect(await page.content()).not.toMatch(/5550 ?0142/);
  await expect(page.getByRole("button", { name: /send/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Get a quote", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Get a quote from Test Welding");
  await page.getByLabel("What needs doing?").fill("Fix a cracked loading ramp");
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("No rush").check();
  await page.getByRole("button", { name: "Next: get in touch" }).click();
  const call = page.getByRole("link", { name: "Call (02) 5550 0142" });
  await expect(call).toHaveAttribute("href", "tel:+61255500142");
  await call.click();
  await expect.poll(async () => (await db()).fencing_job_matches.find((m) => m.listing_id === id(8))?.call_tapped_at).toBeTruthy();
  await look(page, "4-landline");
});

test("a carrier's page leads to the same form", async ({ page }) => {
  await fetch(`${FAKE}/__patch`, { method: "POST", body: JSON.stringify({ table: "listings", match: { id: id(9) }, values: { status: "active" } }) });
  await page.goto("/freight/test-fencer-9");
  expect(await page.content()).not.toMatch(/0491 ?571 ?491/);
  await expect(page.getByRole("link", { name: "Get a quote", exact: true })).toHaveAttribute("href", "/post/work?work=stock_transport&for=test-fencer-9");
});

test("no number at all: say so, and offer others", async ({ page }) => {
  await fetch(`${FAKE}/__patch`, { method: "POST", body: JSON.stringify({ table: "listing_sources", match: { listing_id: id(8) }, values: { raw_payload: {} } }) });
  await page.goto("/services/listing/test-fencer-8");
  await expect(page.getByText(/We don't have a number for them/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Find others near you" })).toHaveAttribute("href", "/post/work?work=welding&postcode=2800");
});

test("onto the jobs board: everyone sees the job, nobody sees the number", async ({ page, browser }) => {
  await page.goto(farmerPage);
  await page.getByRole("button", { name: "Put it on the jobs board" }).click();
  await page.getByLabel("Your first name").fill("Testfarmer");
  await page.getByLabel("Your mobile").fill("0491 570 737");
  await page.getByRole("button", { name: "Put it up" }).click();
  await expect(page.getByText("Tick the box so people who can do it can reach you.")).toBeVisible();
  await page.getByLabel(/Give my name and number/).check();
  await page.getByRole("button", { name: "Put it up" }).click();
  await expect(page.getByRole("heading", { name: "It's on the jobs board" })).toBeVisible();

  const stranger = await phoneOf(browser, "198.51.100.40");
  await stranger.goto("/jobs?postcode=2871");
  await look(stranger, "5-board");
  await stranger.getByRole("link", { name: /Shearing, Parkes 2870/ }).click();
  await expect(stranger.getByRole("link", { name: "Add yourself to take it" })).toBeVisible();
  expect(await stranger.content()).not.toMatch(/Testfarmer|0491 ?570 ?737|61491570737/);
  await look(stranger, "6-take");
  await stranger.context().close();
});

test("add yourself, wait for our OK, take the job, get rated", async ({ page, browser, context }) => {
  test.setTimeout(90_000);
  const me = await phoneOf(browser, "198.51.100.41");
  await me.goto("/post/worker");
  await me.getByLabel("Shearing and crutching").check();
  await me.getByLabel("Farm hand or labourer").check();
  await me.getByLabel("Postcode you work from").fill("2871");
  await me.getByLabel("200 km", { exact: true }).check();
  await me.getByLabel(/Tickets, gear or experience/).fill("Two stands and own gear");
  await me.getByLabel("Your name or business name").fill("Test New Shearer");
  await me.getByLabel("Your mobile").fill("0491 571 804");
  await me.getByLabel(/Show my number on the site/).check();
  await look(me, "7-add-yourself");
  await me.getByRole("button", { name: "Add me" }).click();
  await expect(me.getByRole("heading", { name: "Thanks, you're in." })).toBeVisible();
  await expect(me).toHaveURL(/\/c\/[A-Za-z0-9]{12}\?new=1$/);
  await look(me, "8-your-page");
  const job = (await db()).fencing_jobs.find((j) => j.board_at)!;
  await me.goto(`/jobs/take/${job.reference}`);
  await expect(me.getByText("We're still having a look at your page.")).toBeVisible();

  await context.addCookies([{ ...sessionCookie("staff", FAKE), url: APP }]);
  await page.goto("/dashboard/admin/fencing-jobs");
  const box = page.locator("li", { hasText: "Test New Shearer added themselves" });
  await expect(box).toContainText("Shearing and crutching, Farm hand or labourer");
  await box.getByRole("button", { name: "OK, put them up" }).click();
  await expect(box).toHaveCount(0);

  await me.reload();
  await me.getByRole("button", { name: "I can do it" }).click();
  await expect(me.getByRole("heading", { name: "Ring or text Testfarmer" })).toBeVisible();
  await expect(me.getByRole("link", { name: "Call 0491 570 737" })).toBeVisible();
  await look(me, "9-taken");
  await me.getByRole("button", { name: "I can do it" }).click();
  await me.getByLabel("Give a price").check();
  await me.getByLabel("Your price").fill("5400");
  await me.getByLabel("Whole job").check();
  await me.getByRole("button", { name: "Save my answer" }).click();
  await expect(me.getByRole("heading", { name: "Saved. Now let the farmer know." })).toBeVisible();

  // Only the one who answered can be rated.
  await page.goto(farmerPage);
  if (!(await page.getByLabel("Yes, it's done").isVisible())) await page.getByText("Did the job get done?").click();
  await page.getByLabel("Yes, it's done").check();
  await page.getByRole("radio", { name: "Test Shearing Team" }).check();
  await expect(page.getByLabel(/Great/)).toHaveCount(0);
  await page.getByRole("radio", { name: "Test New Shearer" }).check();
  await page.getByLabel(/Great/).check();
  await page.getByLabel("Anything other farmers should know?").fill("Neat job and quick.");
  await look(page, "10-rate");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Thanks, that's saved.")).toBeVisible();

  const slug = (await db()).listings.find((l) => l.title === "Test New Shearer")!.slug;
  await me.goto(`/services/listing/${slug}`);
  await expect(me.getByText("Neat job and quick.")).toHaveCount(0);
  await page.goto("/dashboard/admin/fencing-jobs");
  await page.getByRole("button", { name: "OK, show it" }).click();
  await expect(page.getByText("Neat job and quick.")).toHaveCount(0);
  await me.goto(`/services/listing/${slug}`);
  await expect(me.getByText("Neat job and quick.")).toBeVisible();
  await expect(me.getByText("5 out of 5 from 1 farmer")).toBeVisible();
  await look(me, "11-profile");
  await me.context().close();
});

test("change your skills from your own page", async ({ page, context }) => {
  const s = await db();
  const listing = s.listings.find((l) => l.title === "Test New Shearer")!;
  const token = s.work_calendar_links.find((l) => l.listing_id === listing.id)!.token;
  await context.clearCookies();
  await page.goto(`/c/${token}`);
  await page.getByText("Your skills and photos").click();
  await expect(page.getByLabel("Shearing and crutching")).toBeChecked();
  await page.getByLabel("Fencing", { exact: true }).check();
  await page.getByLabel("Yards and gates").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  const saved = (await db()).confirmed_fencers.find((c) => c.listing_id === listing.id)!;
  expect(saved.work_types).toEqual(expect.arrayContaining(["shearing", "farm_hand", "fencing"]));
  expect(saved.rating_count).toBe(1);
});
