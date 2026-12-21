// The whole fencing path on a built app with a pretend database and a pretend
// text service (LOCAL ONLY): staff ring and confirm, the farmer finds a card,
// posts a job with a code, three fencers are told, two weeks later the farmer
// says how it went, and the owner sees it. Steps share state, so they run in
// order. Needs SMS_MODE=test and the other settings in README.md.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { sessionCookie } from "./server.mjs";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const APP = process.env.LOCAL_APP_URL ?? "http://localhost:3300";
const PAGE = "/services/fencing-contractor";
const id = (n: number) => `f0000000-0000-4000-8000-00000000000${n}`;
const FARMER = "0491 570 110";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 360, height: 740 } });

type State = {
  db: Record<string, Record<string, unknown>[]>;
  texts: { to: string; body: string }[];
  writes: string[];
  files: string[];
};
const state = async (): Promise<State> => (await fetch(`${FAKE}/__state`)).json();
const patch = (table: string, match: object, values: object) =>
  fetch(`${FAKE}/__patch`, { method: "POST", body: JSON.stringify({ table, match, values }) });

async function as(context: BrowserContext, who: "member" | "staff" | "admin") {
  const c = sessionCookie(who, FAKE);
  await context.addCookies([{ ...c, url: APP }]);
}
async function noSideways(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0], "page scrolls sideways").toBeLessThanOrEqual(w[1]);
}

/** A small real JPEG with an EXIF block that says "GPS-SECRET". */
async function jpegWithExif(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 60;
    c.height = 40;
    c.getContext("2d")!.fillRect(10, 10, 20, 20);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const base = Buffer.from(data, "base64");
  const payload = Buffer.from("Exif\0\0GPS-SECRET");
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, 0, payload.length + 2]), payload]);
  return Buffer.concat([base.subarray(0, 2), seg, base.subarray(2)]);
}

async function confirm(page: Page, n: number, o: { show: boolean; photo?: boolean; skill?: string }) {
  await page.goto(`/dashboard/fencers/${id(n)}`);
  await page.getByLabel(o.skill ?? "Stock fences (hinge joint)").check();
  await page.getByLabel("150 km").check();
  await page.getByLabel("Yes, taking jobs now").check();
  if (o.show) await page.getByLabel("They said yes, show it").check();
  await page.getByLabel("They said yes to job texts").check();
  if (o.photo) {
    await page.locator("input[type=file]").setInputFiles({ name: "fence.jpg", mimeType: "image/jpeg", buffer: await jpegWithExif(page) });
    await page.getByLabel(/They sent us these/).check();
  }
  await page.getByRole("button", { name: "Save as confirmed by phone" }).click();
  await expect(page.getByText(/now shows as confirmed/)).toBeVisible();
}

async function post(page: Page, mobile = FARMER, skill = "Stock fences (hinge joint)") {
  await page.goto("/post/fencing-job");
  await page.getByLabel(skill).check();
  await page.getByLabel("Postcode of the job").fill("2800");
  await page.getByLabel("Your mobile").fill(mobile);
  await page.getByLabel(/Anything else/).fill("About 800m near the creek");
  await page.getByLabel(/Give my number/).check();
  await page.getByRole("button", { name: "Text me the code" }).click();
}
/** Wait for the code screen first, or this reads the job before's code. */
const lastCode = async (page: Page) => {
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  return /code is (\d{6})/.exec((await state()).texts.at(-1)?.body ?? "")?.[1] ?? "none";
};

test.beforeAll(async () => {
  await fetch(`${FAKE}/__reset`);
});

test("before anyone is confirmed: plain list, right heading, no badge, no private numbers", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" })).toBeVisible();
  await expect(page.getByText("Test Fencing One")).toBeVisible();
  await expect(page.getByText(/Nobody around Orange is confirmed yet/)).toBeVisible();
  const html = await page.content();
  expect(html).not.toMatch(/unclaimed profile/i);
  expect(html).not.toContain("0491570006");
  await noSideways(page);
});

test("a fencer's own page ends with Is this you?", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-1");
  await expect(page.getByText(/wasn't posted by the business/i)).toBeVisible();
  const heading = page.getByRole("heading", { name: "Is this you?" });
  await expect(heading).toHaveCount(1);
  const after = await heading.evaluate((h) => {
    const section = h.closest("section")!;
    return section === section.parentElement!.lastElementChild;
  });
  expect(after, "Is this you? is the last thing in the page body").toBe(true);
  const html = await page.content();
  expect(html).not.toMatch(/unclaimed profile/i);
  expect(html).not.toContain("0491570006");
  await noSideways(page);
});

test("the staff screens are for staff", async ({ page, context }) => {
  for (const path of ["/dashboard/fencers", `/dashboard/fencers/${id(1)}`, "/dashboard/admin/fencing-jobs"]) {
    await context.clearCookies();
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/signin\?next=/);
    await as(context, "member");
    await page.goto(path);
    await expect(page.getByText("Staff and admins only."), path).toBeVisible();
    expect(await page.content(), path).not.toContain("0491");
  }
});

test("staff see who to ring, nearest first, and who not to ring", async ({ page, context }) => {
  await as(context, "staff");
  await page.goto("/dashboard/fencers");
  await expect(page.locator("li p.text-lg").first()).toContainText("Test Fencing");
  await expect(page.getByRole("link", { name: "Ring 0491 570 006" })).toHaveAttribute("href", /^tel:/);
  await expect(page.getByText("Do not ring. They asked us not to.")).toBeVisible();
  await page.goto(`/dashboard/fencers/${id(5)}`);
  await expect(page.getByText(/Do not ring/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(0);
  await noSideways(page);
});

test("an empty form explains what's missing and saves nothing", async ({ page, context }) => {
  await as(context, "staff");
  await page.goto(`/dashboard/fencers/${id(1)}`);
  await page.getByRole("button", { name: "Save as confirmed by phone" }).click();
  await expect(page.getByText("Tick at least one kind of fencing.")).toBeVisible();
  await expect(page.getByText("Pick how far they travel.")).toBeVisible();
  expect((await state()).db.confirmed_fencers).toHaveLength(0);
});

test("Ali confirms a fencer: public card, clean photo, private mobile stays private", async ({ page, context, browser }) => {
  await as(context, "staff");
  await confirm(page, 1, { show: true, photo: true });
  const s = await state();
  expect(s.db.confirmed_fencers).toHaveLength(1);
  expect(s.db.confirmed_fencers[0]).toMatchObject({ travel_km: 150, base_postcode: "2800", public_phone: "0491 570 006" });
  expect(s.db.fencer_private[0]).toMatchObject({ text_mobile: "+61491570006" });
  expect(s.db.fencer_private[0].text_consent_at).toBeTruthy();
  const listing = s.db.listings.find((l) => l.id === id(1))!;
  expect(new Date(listing.expires_at as string).getTime()).toBeGreaterThan(Date.now() + 89 * 86_400_000);
  expect(s.files).toHaveLength(1);
  const photo = Buffer.from(await (await fetch(`${FAKE}/storage/v1/object/public/listing-photos/${s.files[0]}`)).arrayBuffer());
  expect(photo.includes("GPS-SECRET")).toBe(false);

  const visitor = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await visitor.goto(PAGE);
  const card = visitor.locator("article", { hasText: "Test Fencing One" });
  await expect(card).toContainText(/Confirmed by phone, \d+ \w+ 20\d\d/);
  await expect(card).toContainText("Travels up to 150 km");
  await expect(card).toContainText("Stock fences (hinge joint)");
  await expect(card.getByRole("link", { name: "Call 0491 570 006" })).toHaveAttribute("href", "tel:0491570006");
  await expect(card.locator("img")).toHaveCount(1);
  // Confirmed ones come first, and aren't repeated in the plain list.
  await expect(visitor.getByText("Test Fencing One")).toHaveCount(1);
  await noSideways(visitor);
  await visitor.goto("/services/listing/test-fencer-1");
  await expect(visitor.getByText(/We rang them on/)).toBeVisible();
  await visitor.context().close();
});

test("a fencer who said don't show my number: not shown anywhere public", async ({ page, context, browser }) => {
  await as(context, "staff");
  await confirm(page, 2, { show: false });
  const visitor = await (await browser.newContext()).newPage();
  for (const path of [PAGE, "/services/listing/test-fencer-2"]) {
    await visitor.goto(path);
    const html = await visitor.content();
    expect(html).toContain("Test Fencing Two");
    expect(html).not.toMatch(/0491 ?570 ?156|\+61491570156/);
  }
  await visitor.context().close();
});

test("only fencers who travel that far show for a typed postcode", async ({ page }) => {
  await page.goto(`${PAGE}?postcode=2830`);
  // Orange to Dubbo is about 150 km each way: One is on the edge, Two is closer.
  await expect(page.locator("article", { hasText: "Test Fencing Two" })).toBeVisible();
  await page.goto(`${PAGE}?postcode=2580`);
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.getByText(/travel as far as Goulburn yet/)).toBeVisible();
});

test("fewer than three fit: nobody is texted and we're told to ring around", async ({ page }) => {
  await post(page);
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(await lastCode(page));
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: "Got it. We'll ring around for you." })).toBeVisible();
  const s = await state();
  expect(s.db.fencing_jobs[0].status).toBe("needs_help");
  expect(s.db.fencing_job_matches).toHaveLength(0);
  expect(s.texts).toHaveLength(1);
  await noSideways(page);
});

test("three fit: three texts, the farmer is told who, codes are never logged", async ({ page, context }) => {
  await as(context, "staff");
  await confirm(page, 3, { show: true });
  await context.clearCookies();
  const before = (await state()).texts.length;
  await post(page);
  const code = await lastCode(page);
  // One wrong go first.
  await page.getByLabel("Code", { exact: true }).fill(code === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByText("That's not the code.")).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: "Done. We've texted three fencers." })).toBeVisible();
  for (const n of ["One", "Two", "Three"]) await expect(page.getByText(`Test Fencing ${n}`)).toBeVisible();
  const s = await state();
  const job = s.db.fencing_jobs.at(-1)!;
  expect(job.status).toBe("matched");
  const sent = s.texts.slice(before + 1);
  expect(sent.map((t) => t.to).sort()).toEqual(["+61491570006", "+61491570156", "+61491570157"]);
  for (const t of sent) {
    expect(t.body).toContain("Ring the farmer: 0491 570 110");
    expect(t.body).toMatch(/Stop these texts: http\S+\/s\/[A-Za-z0-9]{12}$/);
  }
  const log = JSON.stringify(s.db.sms_log);
  expect(log).toContain("******");
  expect(log).not.toContain(code);
  expect(JSON.stringify(job)).not.toContain(code);
});

test("a number that isn't a test phone never gets a text", async ({ page }) => {
  const before = (await state()).texts.length;
  await post(page, "0491 570 313");
  await expect(page.getByText(/only switched on for our own test phones/)).toBeVisible();
  const s = await state();
  expect(s.texts).toHaveLength(before);
  expect(s.db.sms_log.at(-1)).toMatchObject({ status: "blocked_not_test", to_mobile: "+61491570313" });
});

test("five wrong codes lock it, a new code opens it, and the fourth post in a day is refused", async ({ page }) => {
  await post(page);
  const old = await lastCode(page);
  const wrong = old === "111111" ? "222222" : "111111";
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Code", { exact: true }).fill(wrong);
    await page.getByRole("button", { name: "Post my job" }).click();
    await expect.poll(async () => (await state()).db.fencing_jobs.at(-1)!.code_attempts).toBe(i + 1);
    await expect(page.getByRole("button", { name: "Post my job" })).toBeEnabled();
  }
  await page.getByLabel("Code", { exact: true }).fill(old);
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByText(/Too many wrong tries/)).toBeVisible();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText(/New code sent/)).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(await lastCode(page));
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: /We've texted three/ })).toBeVisible();

  const before = (await state()).texts.length;
  await post(page);
  await expect(page.getByText(/has posted 3 jobs today/)).toBeVisible();
  expect((await state()).texts).toHaveLength(before);
});

test("two weeks later: one text, the farmer answers, the owner sees metres and cost", async ({ page, context, request }) => {
  const cron = `${APP}/api/cron/fencing-job-followups?k=test-cron`;
  expect((await request.get(`${APP}/api/cron/fencing-job-followups`)).status()).toBe(401);
  expect(await (await request.get(cron)).json()).toMatchObject({ due: 0, asked: 0 });

  const job = (await state()).db.fencing_jobs.find((j) => j.status === "matched")!;
  await page.goto(`/j/${job.followup_token}`);
  await expect(page.getByRole("heading", { name: /get done/ })).toHaveCount(0);

  await patch("fencing_jobs", { id: job.id }, { matched_at: new Date(Date.now() - 15 * 86_400_000).toISOString() });
  expect(await (await request.get(`${cron}&dry=1`)).json()).toMatchObject({ dry: true, due: 1 });
  expect(await (await request.get(cron)).json()).toMatchObject({ asked: 1 });
  expect(await (await request.get(cron)).json()).toMatchObject({ due: 0, asked: 0 });
  const text = (await state()).texts.at(-1)!;
  expect(text.to).toBe("+61491570110");
  const link = /https?:\/\/\S+\/j\/([A-Za-z0-9]{12})/.exec(text.body)!;
  expect(link[1]).toBe(job.followup_token);

  await page.goto(`/j/${link[1]}`);
  await page.getByLabel("Yes, it's done").check();
  await page.getByLabel("How many metres of fence?").fill("lots");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Just the number/)).toBeVisible();
  await page.getByLabel("How many metres of fence?").fill("800m");
  await page.getByLabel("What did it cost all up?").fill("$12,500");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Thanks, that's saved/)).toBeVisible();

  await as(context, "admin");
  await page.goto("/dashboard");
  const panel = page.getByRole("region", { name: "Fencing jobs" });
  await expect(panel).toContainText("800");
  await expect(panel).toContainText("$12,500");
  await expect(panel).toContainText("$15.63");
  await expect(panel).toContainText("1 job needs us to ring around.");
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Done: 800 m, $12,500")).toBeVisible();
  // The farmer's number shows only on the job we still have to ring about.
  await expect(page.getByRole("link", { name: /Ring the farmer/ })).toHaveCount(1);
  await noSideways(page);
  await page.getByRole("button", { name: "Sorted" }).click();
  await expect(page.getByRole("link", { name: /Ring the farmer/ })).toHaveCount(0);
});

test("the stop link: opening it changes nothing, the button stops the texts", async ({ page }) => {
  const priv = () => state().then((s) => s.db.fencer_private.find((p) => p.listing_id === id(2))!);
  await page.goto(`/s/${(await priv()).stop_token}`);
  await expect(page.getByRole("heading", { name: "Stop job texts?" })).toBeVisible();
  expect((await priv()).text_stopped_at).toBeNull();
  await page.getByRole("button", { name: "Yes, stop the texts" }).click();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  expect((await priv()).text_stopped_at).toBeTruthy();
  expect((await page.goto("/s/AAAAAAAAAAAA"))?.status()).toBe(404);

  // Now only two can be texted, so nobody is.
  await patch("fencing_jobs", { mobile: "+61491570110" }, { created_at: new Date(Date.now() - 3 * 86_400_000).toISOString() });
  await post(page);
  await page.getByLabel("Code", { exact: true }).fill(await lastCode(page));
  const before = (await state()).texts.length;
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page.getByRole("heading", { name: /We'll ring around/ })).toBeVisible();
  expect((await state()).texts).toHaveLength(before);
});

test("taking someone off deletes their photo, mobile and card", async ({ page, context }) => {
  await as(context, "staff");
  await page.goto(`/dashboard/fencers/${id(1)}`);
  await page.getByText("Take them off the confirmed list").click();
  await page.getByRole("button", { name: "Yes, take them off" }).click();
  await expect(page.getByText(/back on the plain list/)).toBeVisible();
  const s = await state();
  expect(s.db.confirmed_fencers.some((c) => c.listing_id === id(1))).toBe(false);
  expect(s.db.fencer_private.some((c) => c.listing_id === id(1))).toBe(false);
  expect(s.files).toHaveLength(0);
});

for (const width of [320, 360, 390]) {
  test(`phone header is one row at ${width}px, and the menu opens and closes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    const box = await page.locator("header").boundingBox();
    expect(box!.height).toBeLessThanOrEqual(64);
    const menu = page.locator("header details");
    await menu.locator("summary").click();
    await expect(menu.getByRole("link", { name: "Find a fencer" })).toBeVisible();
    const m = await menu.locator("nav").boundingBox();
    expect(m!.x).toBeGreaterThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(menu.getByRole("link", { name: "Find a fencer" })).toBeHidden();
    await menu.locator("summary").click();
    await menu.getByRole("link", { name: "Find a fencer" }).click();
    await expect(page).toHaveURL(/fencing-contractor/);
    await expect(menu.getByRole("link", { name: "Find a fencer" })).toBeHidden();
    await noSideways(page);
  });
}

test("the menu and the lists work without JavaScript", async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 740 } })).newPage();
  await page.goto(PAGE);
  await page.locator("header summary").click();
  await expect(page.locator("header details").getByRole("link", { name: "Services" })).toBeVisible();
  await expect(page.getByText("Test Fencing Four")).toBeVisible();
  await page.context().close();
});
