// The whole fencing path on a built app with a pretend database (LOCAL ONLY): a
// farmer posts a job and texts the best three from their own phone, a fencer
// answers from the private link, the job gets done, and our team sees each step
// counted. Steps share state, so they run in order. Nothing is ever sent: the
// checks stop the messages app from opening.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { sessionCookie, UNCLAIMED_BIZ, UNCLAIMED_BIZ_AFTER } from "./server.mjs";

const FAKE = process.env.FAKE_SUPABASE_URL ?? "http://localhost:54421";
const APP = process.env.LOCAL_APP_URL ?? "http://localhost:3300";
const PAGE = "/services/fencing-contractor";
const id = (n: number) => `f0000000-0000-4000-8000-00000000000${n}`;
const PHONE = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
// Addresses reserved for documentation: the farmer, a fencer, and someone else.
const FARMER_IP = "203.0.113.10";
const FENCER_IP = "198.51.100.20";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 360, height: 740 }, userAgent: PHONE, extraHTTPHeaders: { "x-forwarded-for": FARMER_IP } });

type Row = Record<string, unknown>;
type State = { db: Record<string, Row[]>; writes: string[]; files: string[] };
const state = async (): Promise<State> => (await fetch(`${FAKE}/__state`)).json();
const patch = (table: string, match: object, values: object) =>
  fetch(`${FAKE}/__patch`, { method: "POST", body: JSON.stringify({ table, match, values }) });
const matchFor = async (n: number) => (await state()).db.fencing_job_matches.filter((m) => m.listing_id === id(n)).at(-1)!;

/** Tapping Text must never open a messages app on the computer running this. */
const noMessagesApp = (page: Page) =>
  page.addInitScript(() => {
    document.addEventListener("click", (e) => {
      if ((e.target as Element | null)?.closest?.('a[href^="sms:"]')) e.preventDefault();
    });
  });
test.beforeEach(({ page }) => noMessagesApp(page));

async function phoneOf(browser: Browser, ip: string, extra: object = {}): Promise<Page> {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 360, height: 740 },
    userAgent: PHONE,
    extraHTTPHeaders: { "x-forwarded-for": ip },
    ...extra,
  });
  const page = await context.newPage();
  await noMessagesApp(page);
  return page;
}
async function as(context: BrowserContext, who: "member" | "staff" | "admin") {
  await context.addCookies([{ ...sessionCookie(who, FAKE), url: APP }]);
}
async function noSideways(page: Page) {
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
      .map((e) => `${e.tagName}.${e.className} "${(e.textContent ?? "").slice(0, 40)}" ${Math.round(e.getBoundingClientRect().right)}`.slice(0, 200))
      .slice(0, 6)
  );
  expect(w[0], `page scrolls sideways: ${wide.join(" | ")}`).toBeLessThanOrEqual(w[1]);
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
const addPhoto = async (page: Page) => {
  await page.locator("input[type=file]").filter({ visible: true }).setInputFiles({ name: "fence.jpg", mimeType: "image/jpeg", buffer: await jpegWithExif(page) });
  await expect(page.getByRole("img", { name: "Photo 1" })).toBeVisible();
};

async function post(page: Page, o: { skill?: string; postcode?: string; metres?: string } = {}) {
  await page.goto("/post/fencing-job");
  await page.getByLabel(o.skill ?? "Stock fences (hinge joint)").check();
  await page.getByLabel("Postcode of the job").fill(o.postcode ?? "2800");
  await page.getByLabel("About how many metres?").fill(o.metres ?? "800");
  await page.getByLabel("In the next month").check();
  await page.getByRole("button", { name: "Show me the best three" }).click();
}
const names = (page: Page) => page.locator("li h2").allInnerTexts();

let farmerPage = "";

test.beforeAll(async () => {
  await fetch(`${FAKE}/__reset`);
});

test("before anyone is confirmed: plain list, right heading, no private numbers", async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" })).toBeVisible();
  await expect(page.getByText("Test Fencing One")).toBeVisible();
  await expect(page.getByText(/Nobody around Orange is confirmed yet/)).toBeVisible();
  expect(await page.content()).not.toMatch(/0491 ?570 ?006/);
  await noSideways(page);
});

test("search by town or village, one row per fencer, and the Orange guide", async ({ page }) => {
  await page.goto(PAGE);
  // Listed on two sites, shown once.
  await expect(page.getByText(/Test Fencing Asked To Be Left Alone/i)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "What to check before the fencer arrives" })).toHaveAttribute("href", "/guides/orange-fencing");
  const search = async (words: string) => {
    await page.getByLabel("Town or postcode").fill(words);
    await page.getByRole("button", { name: "Search" }).click();
  };
  await search("Molong");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/near Molong 2866/);
  await expect(page.locator("section", { has: page.locator("#other-fencers") }).getByRole("link").first()).toContainText("Test Fencing Two");
  // Not a town we know by name, but somebody listed is based there.
  await patch("businesses", { id: "b0000000-0000-4000-8000-0000000000f4" }, { suburb: "Fixture Creek" });
  await search("fixture creek");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/near Fixture Creek 2794/);
  await patch("businesses", { id: "b0000000-0000-4000-8000-0000000000f4" }, { suburb: "Cowra" });
  await search("nowhere at all");
  await expect(page.getByText(/Postcodes are numbers, like 2800, or type a town/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/near Orange/);
  await noSideways(page);
});

test("Is this you? is asked once on a listing, at the bottom", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-1");
  await expect(page.getByRole("link", { name: "Get a quote" })).toBeVisible();
  await expect(page.getByText(/Is this your business/i)).toHaveCount(0);
  await expect(page.getByText(/Is this you\?/)).toHaveCount(1);
});

test("a page from public information ends with Is this you?", async ({ page }) => {
  await page.goto("/services/listing/test-fencer-1");
  await expect(page.getByText(/We made this page from public information/)).toBeVisible();
  const manage = page.getByRole("link", { name: "Is this you? Manage this profile" });
  await expect(manage).toHaveCount(1);
  const last = await manage.evaluate((h) => {
    const section = h.closest("section")!;
    return section === section.parentElement!.lastElementChild;
  });
  expect(last, "it's the last thing in the page body").toBe(true);
  expect(await page.content()).not.toMatch(/0491 ?570 ?006/);
  await noSideways(page);
});

test("the staff jobs screen is for staff, and the calling screen is gone", async ({ page, context }) => {
  const path = "/dashboard/admin/fencing-jobs";
  await page.goto(path);
  await expect(page).toHaveURL(/\/signin\?next=/);
  await as(context, "member");
  await page.goto(path);
  await expect(page.getByText("Staff and admins only.")).toBeVisible();
  await as(context, "admin");
  expect((await page.goto("/dashboard/fencers"))?.status()).toBe(404);
  await page.goto("/dashboard");
  await expect(page.getByText(/ring fencers/i)).toHaveCount(0);
});

test("an empty job form says what's missing, and starting it is counted once", async ({ page }) => {
  await page.goto("/post/fencing-job?postcode=2866");
  await expect(page.getByLabel("Postcode of the job")).toHaveValue("2866");
  await page.getByRole("button", { name: "Show me the best three" }).click();
  await expect(page.getByText("Pick what you need. Not sure is fine.")).toBeVisible();
  await expect(page.getByText("Pick when you'd like it done.")).toBeVisible();
  await page.getByLabel("Not sure").check();
  await expect(page.getByText("Pick what you need. Not sure is fine.")).toHaveCount(0);
  await page.getByLabel("No rush").check();
  const s = () => state().then((x) => x.db.events.filter((e) => e.event_type === "fencing_job_started"));
  await expect.poll(async () => (await s()).length).toBe(1);
  expect((await s())[0].is_bot).toBe(false);
  expect((await state()).db.fencing_jobs).toHaveLength(0);
  await noSideways(page);
});

test("post a job: the best three, a Text button each, message already written", async ({ page }) => {
  await post(page);
  await expect(page.getByRole("heading", { name: "The best three for this job" })).toBeVisible();
  farmerPage = new URL(page.url()).pathname;
  expect(farmerPage).toMatch(/^\/j\/[A-Za-z0-9]{12}$/);
  // Nearest first. The one who asked to be left alone is next door, and isn't here,
  // under either of the listings we found for them.
  expect(await names(page)).toEqual(["Test Fencing One", "Test Fencing Two", "Test Fencing Three"]);

  const tokens = (await state()).db.fencing_job_matches.map((m) => m.token as string);
  const hrefs = await page.locator('a[href^="sms:"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  expect(hrefs.map((h) => h.split("?")[0])).toEqual(["sms:+61491570006", "sms:+61491570156", "sms:+61491570157"]);
  hrefs.forEach((h, i) => {
    const words = decodeURIComponent(h.split("body=")[1]);
    expect(words).toContain("about 800 m of stock fence near Orange 2800, in the next month");
    expect(words.endsWith(`/j/${tokens[i]}`)).toBe(true);
  });
  // Nobody else's number, and never the fencers' links mixed up with the farmer's.
  const html = await page.content();
  expect(html).not.toMatch(/0491 ?570 ?15[89]/);
  expect(tokens.every((t) => !farmerPage.includes(t))).toBe(true);
  await noSideways(page);

  expect((await matchFor(1)).text_tapped_at).toBeNull();
  await page.getByRole("link", { name: "Text Test Fencing One" }).click();
  await expect(page.getByRole("link", { name: "Text Test Fencing One" })).toHaveText("Text again");
  await expect.poll(async () => (await matchFor(1)).text_tapped_at).not.toBeNull();
  expect((await matchFor(2)).text_tapped_at).toBeNull();

  // The link in the farmer's own text brings them back to their own page.
  await page.goto(`/j/${tokens[0]}`);
  await expect(page).toHaveURL(new RegExp(`${farmerPage}$`));
  await page.goto("/post/fencing-job");
  await expect(page.getByRole("link", { name: /About 800 m of stock fence, Orange 2800/ })).toHaveAttribute("href", farmerPage);
});

test("the fencer's link: the job, one button, a price, and they're confirmed", async ({ browser, page }) => {
  const token = (await matchFor(1)).token as string;
  const fencer = await phoneOf(browser, FENCER_IP);
  const before = (await state()).writes.length;
  await fencer.goto(`/j/${token}`);
  await expect(fencer.getByRole("heading", { name: "A farmer wants a fence near Orange 2800" })).toBeVisible();
  await expect(fencer.getByText("About 800 m of stock fence")).toBeVisible();
  expect(await fencer.content(), "the farmer's own link stays the farmer's").not.toContain(farmerPage.slice(3));
  expect((await state()).writes.length, "opening a link changes nothing").toBe(before);
  await noSideways(fencer);

  await fencer.getByRole("button", { name: "I can do it" }).click();
  await fencer.getByLabel("Give a price").check();
  await fencer.getByRole("button", { name: "Save my answer" }).click();
  await expect(fencer.getByText("Just the dollars, like 9600.")).toBeVisible();
  expect((await state()).db.confirmed_fencers).toHaveLength(0);
  await fencer.getByLabel("Your price").fill("$9,600");
  await fencer.getByLabel("Whole job").check();
  await fencer.getByRole("button", { name: "Save my answer" }).click();
  await expect(fencer.getByRole("heading", { name: "Saved. Now let the farmer know." })).toBeVisible();
  await expect(fencer.getByText("G'day, I can do the fencing near Orange 2800. My price is $9,600 for the job.")).toBeVisible();
  await noSideways(fencer);

  const s = await state();
  expect(s.db.confirmed_fencers).toHaveLength(1);
  expect(s.db.confirmed_fencers[0]).toMatchObject({ listing_id: id(1), confirmed_how: "job_reply", skills: ["hinge_joint"], public_phone: null });
  const listing = s.db.listings.find((l) => l.id === id(1))!;
  expect(new Date(listing.expires_at as string).getTime()).toBeGreaterThan(Date.now() + 89 * 86_400_000);

  // The farmer sees the price; the public sees a confirmed card with no number.
  await page.context().addCookies([{ name: "oc_jobs", value: farmerPage.slice(3), url: APP }]);
  await page.goto(farmerPage);
  await expect(page.getByText("Can do it. $9,600 for the job.")).toBeVisible();
  await page.goto(PAGE);
  const card = page.locator("article", { hasText: "Test Fencing One" });
  await expect(card).toContainText(/Confirmed by the owner, \d+ \w+ 20\d\d/);
  await expect(card.getByRole("link", { name: "Ask for a quote" })).toBeVisible();
  await expect(page.getByText("Test Fencing One")).toHaveCount(1);
  const profile = `/profile/${listing.business_id}`;
  for (const path of [PAGE, "/services/listing/test-fencer-1", profile]) {
    await page.goto(path);
    expect(await page.content(), path).not.toMatch(/0491 ?570 ?006/);
  }
  // Their profile page agrees, and no longer says it's only public information.
  await expect(page.getByText(/Confirmed by the owner, \d+ \w+ 20\d\d/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Is this you? Manage this profile" })).toBeVisible();
  await expect(page.getByText(/We made this page from public information/)).toHaveCount(0);
  await fencer.context().close();
});

test("the fencer adds distance, number and a photo; the photo waits for us", async ({ browser, page, context }) => {
  const fencer = await phoneOf(browser, FENCER_IP);
  await fencer.goto(`/j/${(await matchFor(1)).token}`);
  await fencer.getByText("Get more jobs like this").click();
  await expect(fencer.getByLabel("Stock fences (hinge joint)")).toBeChecked();
  await fencer.getByLabel("150 km").check();
  await fencer.getByLabel(/Show my number, 0491 570 006/).check();
  await addPhoto(fencer);
  await fencer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(fencer.getByText(/That's what farmers see on/)).toBeVisible();
  await fencer.context().close();

  const s = await state();
  expect(s.db.confirmed_fencers[0]).toMatchObject({ travel_km: 150, public_phone: "0491 570 006", photo_urls: [] });
  expect(s.files).toHaveLength(1);
  const photo = Buffer.from(await (await fetch(`${FAKE}/storage/v1/object/public/listing-photos/${s.files[0]}`)).arrayBuffer());
  expect(photo.includes("GPS-SECRET"), "location removed from the photo").toBe(false);

  await page.goto(PAGE);
  const card = page.locator("article", { hasText: "Test Fencing One" });
  await expect(card.getByRole("link", { name: "Call 0491 570 006" })).toHaveAttribute("href", "tel:0491570006");
  await expect(card).toContainText("Travels up to 150 km");
  await expect(card.locator("img")).toHaveCount(0);

  await as(context, "staff");
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Photos from Test Fencing One")).toBeVisible();
  await page.getByRole("button", { name: "OK, show it" }).click();
  await expect(page.getByText("Photos from Test Fencing One")).toHaveCount(0);
  await page.goto(PAGE);
  await expect(card.locator("img")).toHaveCount(1);
  await noSideways(page);
});

test("a time to ring works too", async ({ browser, page }) => {
  const fencer = await phoneOf(browser, FENCER_IP);
  await fencer.goto(`/j/${(await matchFor(2)).token}`);
  await fencer.getByRole("button", { name: "I can do it" }).click();
  await fencer.getByLabel("Give a time to ring").check();
  await fencer.getByLabel("What day will you ring?").selectOption({ label: "Tomorrow" });
  await fencer.getByLabel("Evening").check();
  await fencer.getByRole("button", { name: "Save my answer" }).click();
  await expect(fencer.getByText(/I'll ring you \w+ \d+ \w+, in the evening\./)).toBeVisible();
  await fencer.context().close();
  await page.goto(farmerPage);
  await expect(page.getByText(/Can do it\. Will ring \w+ \d+ \w+, in the evening\./)).toBeVisible();
});

test("an answer from the farmer's own connection doesn't confirm anyone until we look", async ({ browser, page, context }) => {
  const sameHouse = await phoneOf(browser, FARMER_IP);
  await sameHouse.goto(`/j/${(await matchFor(3)).token}`);
  await sameHouse.getByRole("button", { name: "I can do it" }).click();
  await sameHouse.getByLabel("Give a price").check();
  await sameHouse.getByLabel("Your price").fill("12.50");
  await sameHouse.getByLabel("A metre").check();
  await sameHouse.getByRole("button", { name: "Save my answer" }).click();
  await expect(sameHouse.getByText(/We'll have a quick look/)).toBeVisible();
  await sameHouse.context().close();
  expect((await state()).db.confirmed_fencers.some((c) => c.listing_id === id(3))).toBe(false);

  await as(context, "staff");
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Is this really Test Fencing Three?")).toBeVisible();
  await noSideways(page);
  await page.getByRole("button", { name: "OK, confirm them" }).click();
  await expect(page.getByText("Is this really Test Fencing Three?")).toHaveCount(0);
  expect((await state()).db.confirmed_fencers.some((c) => c.listing_id === id(3))).toBe(true);
});

test("the job's done: the fencer says so, the farmer gives metres and cost, it counts for the fencer", async ({ browser, page }) => {
  const fencer = await phoneOf(browser, FENCER_IP);
  await fencer.goto(`/j/${(await matchFor(2)).token}`);
  await fencer.getByText("Finished the job?").click();
  await addPhoto(fencer);
  await fencer.getByRole("button", { name: "It's finished" }).click();
  await expect(fencer.getByText(/the fence is finished\. Can you tap this/)).toBeVisible();
  await fencer.context().close();
  expect((await state()).db.confirmed_fencers.find((c) => c.listing_id === id(2))!.jobs_done, "their word alone doesn't count").toBe(0);

  await page.goto(farmerPage);
  await expect(page.getByText("They say it's finished.")).toBeVisible();
  await page.getByLabel("Yes, it's done").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Pick who did it.")).toBeVisible();
  await page.getByRole("radio", { name: "Test Fencing Two" }).check();
  await expect(page.getByLabel("How many metres?")).toHaveValue("800");
  await page.getByLabel("How many metres?").fill("lots");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Just the number, like 800/)).toBeVisible();
  await page.getByLabel("How many metres?").fill("800m");
  await page.getByLabel("What did it cost all up?").fill("$12,500");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Thanks, that's saved.")).toBeVisible();
  // Saving twice still counts once.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Thanks, that's saved.")).toBeVisible();
  const s = await state();
  expect(s.db.confirmed_fencers.find((c) => c.listing_id === id(2))!.jobs_done).toBe(1);
  expect(s.db.fencing_jobs[0]).toMatchObject({ outcome: "done", outcome_metres: 800, outcome_cost: 12500 });
  await page.goto(PAGE);
  await expect(page.locator("article", { hasText: "Test Fencing Two" })).toContainText("1 finished job, confirmed by the farmer");
  expect(await page.content(), "the cost is only for our team").not.toMatch(/12,?500/);
});

test("finished jobs move someone up the list and up the best three", async ({ browser, page }) => {
  await patch("confirmed_fencers", { listing_id: id(2) }, { jobs_done: 5 });
  await page.goto(PAGE);
  await expect(page.locator("article h3").first()).toHaveText("Test Fencing Two");
  const farmer = await phoneOf(browser, "203.0.113.11");
  await post(farmer);
  await expect(farmer.getByRole("heading", { name: "The best three for this job" })).toBeVisible();
  expect((await names(farmer))[0]).toBe("Test Fencing Two");
  await farmer.context().close();
});

test("mesh and pickets: metres filled in, and an honest answer if Daryl didn't get it", async ({ page }) => {
  await page.goto(farmerPage);
  await page.getByRole("button", { name: "Get the mesh and pickets priced" }).click();
  await expect(page.getByLabel("Metres of fence")).toHaveValue("800");
  await page.getByLabel("Your name").fill("Test Farmer");
  await page.getByLabel("Your mobile").fill("0491 570 110");
  await page.getByRole("button", { name: "Send to Daryl" }).click();
  expect((await state()).db.fencing_jobs[0].materials_asked_at, "not without a yes").toBeNull();
  await page.getByLabel(/Send my name, number and job to Daryl/).check();
  // Email is switched off here, so this must own up and give the phone number.
  await page.getByRole("button", { name: "Send to Daryl" }).click();
  await expect(page.getByText(/That didn't reach Daryl\. Ring/)).toBeVisible();
  expect((await state()).db.fencing_jobs[0].materials_asked_at, "they can try again").toBeNull();
  await noSideways(page);
});

test("each step is counted on the dashboard", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto("/dashboard");
  const panel = page.getByRole("region", { name: "Jobs", exact: true });
  const count = (label: string) => panel.getByRole("listitem").filter({ hasText: label }).locator("span").last();
  const s = await state();
  await expect(count("Started a job")).toHaveText(String(new Set(s.db.events.filter((e) => e.event_type === "fencing_job_started").map((e) => e.session_id)).size));
  await expect(count("Posted it")).toHaveText("2");
  await expect(count("Tapped Text")).toHaveText("1");
  await expect(count("Got an answer")).toHaveText("1");
  await expect(count("Job done")).toHaveText("1");
  await expect(panel).toContainText("$12,500");
  await expect(panel).toContainText("$15.63");
  await expect(panel).toContainText("1 thing is waiting for your OK.");
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("Done by Test Fencing Two, 800 m, $12,500")).toBeVisible();
  await noSideways(page);
});

test("a fencer who says stop isn't shown to farmers any more", async ({ browser, page }) => {
  const token = (await matchFor(1)).token as string;
  const fencer = await phoneOf(browser, FENCER_IP);
  await fencer.goto(`/j/${token}`);
  await fencer.getByRole("button", { name: "Don't show me to farmers posting jobs" }).click();
  await expect(fencer.getByText("You won't be shown to farmers posting jobs.")).toBeVisible();
  await page.goto(farmerPage);
  await expect(page.getByRole("link", { name: "Text Test Fencing One" })).toHaveCount(0);
  const farmer = await phoneOf(browser, "203.0.113.12");
  await post(farmer);
  await expect(farmer.getByRole("heading", { name: "The best three for this job" })).toBeVisible();
  expect(await names(farmer)).not.toContain("Test Fencing One");
  await fencer.getByRole("button", { name: "Show me to farmers again" }).click();
  await expect(fencer.getByRole("button", { name: "Don't show me to farmers posting jobs" })).toBeVisible();
  await fencer.context().close();
  await farmer.context().close();
});

test("add yourself: nothing shows until we say OK, then a full card", async ({ browser, page, context }) => {
  const me = await phoneOf(browser, "198.51.100.30");
  await me.goto("/post/fencer");
  await me.getByRole("button", { name: "Add me" }).click();
  await expect(me.getByText("6 answers above need fixing.")).toBeVisible();
  await me.getByLabel("Yards and gates").check();
  await me.getByLabel("Postcode you work from").fill("2799");
  await me.getByLabel("100 km", { exact: true }).check();
  await addPhoto(me);
  await me.getByLabel("Your name or business name").fill("Test Self Added Fencing");
  await me.getByLabel("Your mobile").fill("0491 570 313");
  await me.getByLabel(/Show my number on the site/).check();
  await noSideways(me);
  await me.getByRole("button", { name: "Add me" }).click();
  await expect(me.getByRole("heading", { name: "Thanks, you're in." })).toBeVisible();
  await me.goto(PAGE);
  await expect(me.getByText("Test Self Added Fencing")).toHaveCount(0);

  await as(context, "staff");
  await page.goto("/dashboard/admin/fencing-jobs");
  const box = page.locator("li", { hasText: "Test Self Added Fencing added themselves" });
  await expect(box).toContainText("Blayney 2799, up to 100 km. 0491 570 313");
  await expect(box.locator("img")).toHaveCount(1);
  await box.getByRole("button", { name: "OK, put them up" }).click();
  await expect(page.getByText("Test Self Added Fencing added themselves")).toHaveCount(0);

  await me.goto(PAGE);
  const card = me.locator("article", { hasText: "Test Self Added Fencing" });
  await expect(card.getByRole("link", { name: "Call 0491 570 313" })).toBeVisible();
  await expect(card.locator("img")).toHaveCount(1);
  await card.getByRole("link", { name: "See more" }).click();
  await expect(me.getByRole("heading", { level: 1 })).toContainText("Test Self Added Fencing");
  await noSideways(me);
  await me.context().close();
});

test("adding yourself with a mobile we already list updates that listing, not a second one", async ({ browser, page, context }) => {
  const me = await phoneOf(browser, "198.51.100.31");
  await me.goto("/post/fencer");
  await me.getByLabel("Electric fences").check();
  await me.getByLabel("Postcode you work from").fill("2794");
  await me.getByLabel("200 km", { exact: true }).check();
  await me.getByLabel("Your name or business name").fill("Four Again");
  await me.getByLabel("Your mobile").fill("0491570158");
  await me.getByLabel(/Show my number on the site/).check();
  await me.getByRole("button", { name: "Add me" }).click();
  await expect(me.getByRole("heading", { name: "Thanks, you're in." })).toBeVisible();
  await me.context().close();
  await as(context, "staff");
  await page.goto("/dashboard/admin/fencing-jobs");
  await expect(page.getByText("This mobile is already on a listing. OK updates that one.")).toBeVisible();
  await page.getByRole("button", { name: "OK, put them up" }).click();
  await expect(page.getByText("Four Again added themselves")).toHaveCount(0);
  await page.goto(PAGE);
  await expect(page.locator("article", { hasText: "Test Fencing Four" })).toContainText("Travels up to 200 km");
  await expect(page.getByText("Four Again")).toHaveCount(0);
});

test("nobody close enough: says so and offers the jobs board", async ({ browser }) => {
  const farmer = await phoneOf(browser, "203.0.113.13");
  await post(farmer, { postcode: "4870" });
  await expect(farmer.getByRole("heading", { name: "Nobody close enough yet" })).toBeVisible();
  await expect(farmer.getByRole("heading", { name: "Put it on the jobs board" })).toBeVisible();
  await expect(farmer.getByRole("button", { name: "Put it up" })).toBeVisible();
  await noSideways(farmer);
  await farmer.context().close();
});

test("someone posting job after job to collect numbers is stopped at five an hour", async ({ browser }) => {
  const farmer = await phoneOf(browser, "203.0.113.14");
  for (let i = 0; i < 5; i++) {
    await post(farmer);
    await expect(farmer).toHaveURL(/\/j\/[A-Za-z0-9]{12}$/);
  }
  await post(farmer);
  await expect(farmer.getByText(/That's a lot of jobs in a short time/)).toBeVisible();
  await farmer.context().close();
});

test("made-up links lead nowhere", async ({ page }) => {
  for (const t of ["AAAAAAAAAAAA", "x", "practice-farmer"]) expect((await page.goto(`/j/${t}`))?.status(), t).toBe(404);
});

test("taking a confirmation back removes the card, the photos and the count", async ({ page, context }) => {
  await as(context, "staff");
  await page.goto("/dashboard/admin/fencing-jobs");
  const row = page.locator("li", { hasText: "Done by Test Fencing Two" });
  await row.getByText("Wrong person answered?").click();
  await row.getByRole("button", { name: "Take back the confirmation for Test Fencing Two" }).click();
  await expect.poll(async () => (await state()).db.confirmed_fencers.some((c) => c.listing_id === id(2))).toBe(false);
  expect((await state()).db.fencer_photos.filter((p) => p.listing_id === id(2)).every((p) => p.status === "removed")).toBe(true);
  await page.goto(PAGE);
  await expect(page.locator("article", { hasText: "Test Fencing Two" })).toHaveCount(0);
  await expect(page.getByText("Test Fencing Two")).toBeVisible();
});

test("nobody reads the word unclaimed, on any page", async ({ page, context }) => {
  const look = async (paths: string[]) => {
    for (const path of paths) {
      await page.goto(path);
      const seen = await page.evaluate(() => document.body.textContent!.replace(/<[^>]*>/g, " "));
      const words = await page.locator("body").innerText();
      const meta = await page.evaluate(() => [document.title, ...[...document.querySelectorAll("meta")].map((m) => m.content)].join(" "));
      expect(`${words} ${meta}`, path).not.toMatch(/unclaimed/i);
      expect(seen.length, path).toBeGreaterThan(0);
    }
  };
  await look(["/", PAGE, `${PAGE}?postcode=2546`, "/services", "/services/listing/test-fencer-4", "/services/listing/test-fencer-3", "/profiles", `/profile/${UNCLAIMED_BIZ}`, `/profile/${UNCLAIMED_BIZ_AFTER}`, "/post", "/post/fencer", "/about", "/faq", "/privacy", "/terms", farmerPage]);
  await as(context, "admin");
  await look(["/dashboard", "/dashboard/admin/fencing-jobs", "/dashboard/admin/enquiries", "/dashboard/admin/contractor-outreach", "/dashboard/admin/analytics", "/dashboard/admin/claims", "/dashboard/admin/expiring", "/dashboard/settings", "/dashboard/admin/import", "/dashboard/directory/add", "/dashboard/admin/hub-queue"]);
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
    await expect(menu.getByRole("link", { name: "Looking for work? Add yourself" })).toHaveAttribute("href", "/post/worker");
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
  const page = await phoneOf(browser, FARMER_IP, { javaScriptEnabled: false });
  await page.goto(PAGE);
  await page.locator("header summary").click();
  await expect(page.locator("header details").getByRole("link", { name: "Services" })).toBeVisible();
  await expect(page.getByText("Test Fencing Four")).toBeVisible();
  await page.context().close();
});
