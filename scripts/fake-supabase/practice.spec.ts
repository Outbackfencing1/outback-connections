// The draft preview (practice mode): anyone can click through every new screen
// with made-up fencers, and nothing is saved, texted or signed in to.
// PRACTICE_SHOTS_DIR=<folder> also saves the phone screenshots.
import { expect, test, type Page } from "@playwright/test";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const SHOTS = process.env.PRACTICE_SHOTS_DIR;

test.use({ baseURL: process.env.PRACTICE_APP_URL ?? "http://localhost:3301", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

const shot = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};
const writes = async (): Promise<string[]> => (await (await fetch(`${FAKE}/__state`)).json()).writes;
const noSideways = async (page: Page) => {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0], "page scrolls sideways").toBeLessThanOrEqual(w[1]);
};

test.beforeAll(async () => {
  await fetch(`${FAKE}/__reset`);
});
test.afterEach(async () => {
  const s = await (await fetch(`${FAKE}/__state`)).json();
  expect(s.texts, "nobody texted").toHaveLength(0);
  expect((await writes()).filter((w) => /fenc|sms/.test(w)), "nothing saved").toEqual([]);
});

test("listings: sample fencers are labelled, big cards first, plain list after", async ({ page }) => {
  await page.goto("/services/fencing-contractor");
  for (const c of await page.locator("article").all()) await expect(c).toContainText("Sample, not a real business");
  await expect(page.locator("article").first()).toContainText("Confirmed by phone");
  const card = (await page.locator("article").first().boundingBox())!;
  const list = (await page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" }).boundingBox())!;
  expect(card.y).toBeLessThan(list.y);
  await noSideways(page);
  await shot(page, "1-listings");
  await page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" }).scrollIntoViewIfNeeded();
  await shot(page, "2-not-confirmed-list");
});

test("a sample fencer's page opens", async ({ page }) => {
  await page.goto("/services/listing/sample-fencer-1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Is this you?" })).toHaveCount(1);
  await noSideways(page);
  await shot(page, "3-fencer-page", true);
});

test("post a job, start to finish", async ({ page }) => {
  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "Post a job" }).click();
  await expect(page).toHaveURL(/\/post\/fencing-job/);
  await page.getByRole("button", { name: "Text me the code" }).click();
  await expect(page.locator("form").getByRole("alert")).not.toHaveCount(0);
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("Your mobile").fill("0491 570 110");
  await page.getByLabel(/Give my number/).check();
  // Fixing an answer clears its warning.
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "4-post-a-job");
  await page.getByRole("button", { name: "Text me the code" }).click();
  await page.getByLabel("Code", { exact: true }).fill("123456");
  await shot(page, "5-code");
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: "Done. We've texted three fencers." })).toBeVisible();
  await expect(page.getByText(/Nothing was saved and nobody was texted/)).toBeVisible();
  await noSideways(page);
  await shot(page, "6-done");
});

test("a job nobody suits: we ring around", async ({ page }) => {
  await page.goto("/post/fencing-job?postcode=2880");
  await page.getByLabel("Not sure").check();
  await page.getByLabel("Your mobile").fill("0491 570 110");
  await page.getByLabel(/Give my number/).check();
  await page.getByRole("button", { name: "Text me the code" }).click();
  await page.getByLabel("Code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: "Got it. We'll ring around for you." })).toBeVisible();
});

test("Ali's screens open without signing in, and save nothing", async ({ page }) => {
  await page.goto("/dashboard/fencers");
  await expect(page.getByRole("heading", { name: "Ring fencers" })).toBeVisible();
  await noSideways(page);
  await shot(page, "7-ring-fencers");
  await page.getByRole("link", { name: "Fill in what they said" }).first().click();
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("100 km", { exact: true }).check();
  await page.getByLabel("Yes, taking jobs now").check();
  await noSideways(page);
  await shot(page, "8-confirm-form", true);
  await page.getByRole("button", { name: "Save as confirmed by phone" }).click();
  await expect(page.getByText(/nothing was saved/)).toBeVisible();
});

test("the jobs screen and the two-week question", async ({ page }) => {
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Sample numbers for the draft")).toBeVisible();
  await noSideways(page);
  await shot(page, "9-dashboard-jobs");
  await page.goto("/j/practice");
  await page.getByLabel("Yes, it's done").check();
  await page.getByLabel("How many metres of fence?").fill("800");
  await page.getByLabel("What did it cost all up?").fill("12500");
  await shot(page, "10-two-weeks-later");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Thanks, that's saved/)).toBeVisible();
});

test("the menu, one row", async ({ page }) => {
  await page.goto("/");
  expect((await page.locator("header").boundingBox())!.height).toBeLessThanOrEqual(64);
  await page.locator("header summary").click();
  await shot(page, "11-menu");
});

test("practice mode never opens the rest of the dashboard", async ({ page }) => {
  for (const path of ["/dashboard", "/dashboard/admin/enquiries", "/dashboard/admin/contractor-outreach"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/signin\?next=/);
  }
});
