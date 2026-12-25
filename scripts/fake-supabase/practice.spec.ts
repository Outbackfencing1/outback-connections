// The draft preview (practice mode): anyone can click through every new screen
// with made-up fencers, and nothing is saved, sent or signed in to.
// PRACTICE_SHOTS_DIR=<folder> also saves the phone screenshots.
import { expect, test, type Page } from "@playwright/test";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const SHOTS = process.env.PRACTICE_SHOTS_DIR;
const TWO_MINUTES = 120_000;

test.use({ baseURL: process.env.PRACTICE_APP_URL ?? "http://localhost:3301", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

/** `whole`: from the top down to the footer. */
const shot = async (page: Page, name: string, whole = false) => {
  if (!SHOTS) return;
  const main = (await page.locator("main").first().boundingBox())!;
  await page.screenshot({
    path: `${SHOTS}/${name}.png`,
    ...(whole ? { fullPage: true, clip: { x: 0, y: 0, width: 390, height: main.y + main.height } } : {}),
  });
};
const noSideways = async (page: Page) => {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0], "page scrolls sideways").toBeLessThanOrEqual(w[1]);
};
const top = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));

test.beforeEach(({ page }) =>
  // Never open a messages app on the computer running this.
  page.addInitScript(() => {
    document.addEventListener("click", (e) => {
      if ((e.target as Element | null)?.closest?.('a[href^="sms:"]')) e.preventDefault();
    });
  })
);

let before: string[] = [];
const sampleWrites = async (): Promise<string[]> => {
  const s = await (await fetch(`${FAKE}/__state`)).json();
  return s.db.listings.filter((l: { title: string }) => /practice person/i.test(l.title)).map((l: { title: string }) => l.title);
};
test.beforeAll(async () => {
  before = await sampleWrites();
});
test.afterAll(async () => {
  expect(await sampleWrites(), "nothing saved").toEqual(before);
});

test("listings: sample fencers are labelled, big cards first, plain list after", async ({ page }) => {
  await page.goto("/services/fencing-contractor");
  for (const c of await page.locator("article").all()) await expect(c).toContainText("Sample, not a real business");
  await expect(page.locator("article").first()).toContainText("Confirmed by the owner");
  await expect(page.locator("article").first()).toContainText("4 finished jobs");
  const card = (await page.locator("article").first().boundingBox())!;
  const heading = page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" });
  expect(card.y).toBeLessThan((await heading.boundingBox())!.y);
  await noSideways(page);
  await shot(page, "1-listings");
  await heading.scrollIntoViewIfNeeded();
  await shot(page, "2-not-confirmed-list");
});

test("the foot of a page listed from public information", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-4");
  const heading = page.getByRole("link", { name: "Is this you? Manage this profile" });
  await heading.scrollIntoViewIfNeeded();
  await noSideways(page);
  await shot(page, "3-is-this-you");
});

test("a sample fencer's page opens", async ({ page }) => {
  await page.goto("/services/listing/sample-fencer-1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await noSideways(page);
});

test("post a job, start to finish", async ({ page }) => {
  const from = Date.now();
  await page.goto("/");
  await page.locator("header").getByRole("link", { name: "Post a job" }).click();
  await page.getByRole("button", { name: "Fencing", exact: true }).click();
  await expect(page).toHaveURL(/\/post\/fencing-job/);
  await page.getByRole("button", { name: "Show me the best three" }).click();
  await expect(page.locator("form").getByRole("alert")).not.toHaveCount(0);
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("About how many metres?").fill("800");
  await page.getByLabel("In the next month").check();
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await top(page);
  await shot(page, "4-post-a-job", true);
  await page.getByRole("button", { name: "Show me the best three" }).click();

  await expect(page.getByRole("heading", { name: "The best three for this job" })).toBeVisible();
  expect(Date.now() - from).toBeLessThan(TWO_MINUTES);
  await expect(page.locator('a[href^="sms:"]')).toHaveCount(3);
  await noSideways(page);
  await top(page);
  await shot(page, "5-best-three", true);
  await page.locator('a[href^="sms:"]').first().click();
  await expect(page.locator('a[href^="sms:"]').first()).toHaveText("Text again");
  await page.getByText("Not on your phone?").first().click();
  const message = await page.locator('a[href^="sms:"]').first().getAttribute("href");
  const link = decodeURIComponent(message!.split("body=")[1]).match(/https?:\/\/\S+$/)![0];
  expect(link).toContain("/j/practice-fencer");

  await page.getByRole("button", { name: "Get the mesh and pickets priced" }).click();
  await expect(page.getByLabel("Metres of fence")).toHaveValue("800");
  await page.getByLabel("Your name").fill("Practice Person");
  await page.getByLabel("Your mobile").fill("0491 570 110");
  await page.getByLabel(/Send my name, number and job to Daryl/).check();
  await page.locator("section", { has: page.getByRole("heading", { name: "Need the materials too?" }) }).scrollIntoViewIfNeeded();
  await shot(page, "8-mesh-price");
  await page.getByRole("button", { name: "Send to Daryl" }).click();
  await expect(page.getByText(/^Sent to Daryl/)).toBeVisible();

  await page.getByText("Did the job get done?").click();
  await page.getByLabel("Yes, it's done").check();
  await page.getByRole("radio", { name: "Sample Fencing Molong" }).check();
  await page.getByLabel("What did it cost all up?").fill("$12,500");
  await page.getByText("Did the job get done?").scrollIntoViewIfNeeded();
  await shot(page, "9-job-done");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Thanks, that's saved.")).toBeVisible();

  // What the fencer gets when they tap the link in the text.
  await page.goto(link);
  await expect(page.getByRole("heading", { name: /A farmer wants a fence near Orange/ })).toBeVisible();
  await noSideways(page);
  await shot(page, "6-fencer-opens-link");
  await page.getByRole("button", { name: "I can do it" }).click();
  await page.getByLabel("Give a price").check();
  await page.getByLabel("Your price").fill("9600");
  await page.getByLabel("Whole job").check();
  await page.getByRole("button", { name: "Save my answer" }).click();
  await expect(page.getByRole("heading", { name: "Saved. Now let the farmer know." })).toBeVisible();
  await noSideways(page);
  await shot(page, "7-fencer-answered");
});

test("add yourself in under two minutes", async ({ page }) => {
  const from = Date.now();
  await page.goto("/post/fencer");
  await page.getByLabel("Stock fences (hinge joint)").check();
  await page.getByLabel("Yards and gates").check();
  await page.getByLabel("Postcode you work from").fill("2800");
  await page.getByLabel("100 km", { exact: true }).check();
  await page.getByLabel("Your name or business name").fill("Practice Person Fencing");
  await page.getByLabel("Your mobile").fill("0491 570 110");
  await page.getByLabel(/Show my number on the site/).check();
  await noSideways(page);
  await top(page);
  await shot(page, "10-add-yourself", true);
  await page.getByRole("button", { name: "Add me" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, you're in." })).toBeVisible();
  expect(Date.now() - from).toBeLessThan(TWO_MINUTES);
});

test("the jobs screen: five steps counted, and things to OK", async ({ page }) => {
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Sample numbers for the draft")).toBeVisible();
  for (const step of ["Started a job", "Posted it", "Tapped Text or Call", "Got an answer", "Job done"]) await expect(page.getByText(step, { exact: true })).toBeVisible();
  await noSideways(page);
  await shot(page, "11-dashboard");
});

test("the menu, one row", async ({ page }) => {
  await page.goto("/");
  expect((await page.locator("header").boundingBox())!.height).toBeLessThanOrEqual(64);
  await page.locator("header summary").click();
  await shot(page, "12-menu");
});

test("practice mode never opens the rest of the dashboard", async ({ page }) => {
  for (const path of ["/dashboard", "/dashboard/admin/enquiries", "/dashboard/admin/contractor-outreach"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/signin\?next=/);
  }
});
