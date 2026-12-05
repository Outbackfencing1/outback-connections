// LOCAL ONLY: the no-account fencing flow at phone size, against the fake
// Supabase (server.mjs). A farmer scans the QR code on an order insert
// (/job), fills the form, and lands on "Posted". Screenshots go to SHOT_DIR.
// Needs a build with SUPABASE_SERVICE_ROLE_KEY and URL_SIGNING_SECRET set to
// fake values, NEXT_PUBLIC_SUPABASE_URL pointing at the fake.
import { expect, test } from "@playwright/test";
import path from "node:path";

const SHOTS = process.env.SHOT_DIR ?? "test-results/walkthrough";
const shot = (name: string) => path.join(SHOTS, `${name}.png`);

// A 1x1 PNG, so the photo path (shrink in the browser, upload) runs too.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

test("QR code to posted job, no account, at phone size", async ({ page }) => {
  const started = Date.now();

  // 1. The QR code on the insert
  await page.goto("/job");
  await expect(page).toHaveURL(/\/post\/service\/request\?.*utm_source=order_insert/);
  await expect(page.getByRole("heading", { level: 1, name: /post your fencing job free/i })).toBeVisible();
  await page.screenshot({ path: shot("1-form-top"), fullPage: false });
  await page.screenshot({ path: shot("2-form-full"), fullPage: true });

  // 2. A mistake first: the form explains it and keeps what was typed
  await page.getByLabel(/what fencing do you need/i).fill("About 2 km of boundary fence, 7 line plain wire with steel posts, house paddock.");
  await page.getByLabel(/postcode of the job/i).fill("2800");
  await page.getByLabel(/your first name/i).fill("Sam");
  await page.getByLabel(/^mobile/i).fill("02 6365 0000");
  await page.waitForTimeout(3200); // the bot time trap is 3 seconds
  await page.getByRole("button", { name: /post my fencing job/i }).click();
  const err = page.getByText(/enter an australian mobile number/i);
  await expect(err).toBeVisible();
  await expect(page.getByLabel(/^mobile/i)).toBeFocused();
  // On a phone the message must not sit under the sticky header.
  await expect(err).toBeInViewport();
  const header = await page.locator("header").first().boundingBox();
  const errBox = await err.boundingBox();
  expect(errBox!.y).toBeGreaterThan(header!.y + header!.height);
  await page.screenshot({ path: shot("3-mobile-error"), fullPage: false });
  await expect(page.getByLabel(/postcode of the job/i)).toHaveValue("2800");

  // 3. Fix it, add a photo, post
  await page.getByLabel(/^mobile/i).fill("0412 000 000");
  await page.locator("input[type='file'][name='photos']").setInputFiles({ name: "fence.png", mimeType: "image/png", buffer: PNG });
  await page.screenshot({ path: shot("4-ready-to-post"), fullPage: true });
  await page.getByRole("button", { name: /post my fencing job/i }).click();

  // 4. Posted
  await expect(page).toHaveURL(/\/post\/posted\?kind=service_request&ref=REQ-[A-Z0-9]{8}/);
  await expect(page.getByRole("heading", { level: 1, name: /posted — contractors will contact you/i })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("link", { name: /create an account to manage this job/i })).toBeVisible();
  await page.screenshot({ path: shot("5-posted"), fullPage: true });

  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`walkthrough: QR scan to "Posted" in ${seconds}s of browser time (includes a deliberate mistake and the 3s trap)`);
  expect(seconds).toBeLessThan(60);
});
