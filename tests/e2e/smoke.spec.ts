import { expect, test as base, type APIRequestContext } from "@playwright/test";

// Read-only smoke: the farmer's path and the honesty rules, on a real deploy.
// Never submits a form, never signs in, never writes. Safe to run against
// production. The user agent contains "HeadlessChrome" so analytics flags it
// as a crawler and it doesn't pollute the traction numbers.
//
// Data-dependent checks skip rather than fail when the directory is empty on
// the target (previews may point at an empty branch database).

// Checks that must not follow redirects need the app's own first response.
// With x-vercel-set-bypass-cookie, Vercel answers a cookieless request with a
// 307 that sets the bypass cookie, which page navigations follow silently but
// a maxRedirects: 0 request would report. `direct` sends the bypass header
// alone, so Vercel passes the request straight to the app.
const test = base.extend<{ direct: APIRequestContext }>({
  direct: async ({ playwright, baseURL, extraHTTPHeaders, storageState, userAgent }, provide) => {
    const headers = { ...(extraHTTPHeaders ?? {}) };
    delete headers["x-vercel-set-bypass-cookie"];
    const ctx = await playwright.request.newContext({ baseURL, extraHTTPHeaders: headers, storageState, userAgent });
    await provide(ctx);
    await ctx.dispose();
  },
});

test("home: the fencing door is open", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const nav = page.locator("header");
  await expect(nav.getByRole("link", { name: "Services" }).first()).toBeVisible();
  const finder = page.getByRole("heading", { name: /need a fencing contractor/i });
  if (await finder.isVisible()) {
    await expect(page.getByRole("button", { name: /find contractors/i })).toBeVisible();
  }
});

test("contractor directory: category page, region chips, listing detail with the quote door", async ({ page }) => {
  await page.goto("/services/fencing-contractor");
  await expect(page.getByRole("heading", { level: 1, name: /fencing contractor/i })).toBeVisible();

  // On a draft the made-up samples come first; they have no quote form.
  const cards = page.locator("a[href^='/services/listing/']:not([href*='sample-fencer'])");
  if ((await cards.count()) === 0) test.skip(true, "no contractors on this deploy");

  const regionNav = page.getByRole("navigation", { name: /browse by region/i });
  if (await regionNav.isVisible()) {
    const href = await regionNav.getByRole("link").first().getAttribute("href");
    expect(href).toMatch(/^\/services\/fencing-contractor\/[a-z0-9-]+$/);
  }

  await cards.first().click();
  await expect(page).toHaveURL(/\/services\/listing\//);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // A fencer we can put a farmer in touch with: the short job form, theirs first.
  const direct = page.getByRole("link", { name: "Get a quote", exact: true });
  if (await direct.isVisible()) {
    await expect(direct).toHaveAttribute("href", /^\/post\/fencing-job\?for=[a-zA-Z0-9-]+/);
    return;
  }

  const quote = page.locator("summary", { hasText: /get a quote/i });
  await expect(quote).toBeVisible();
  // Without JavaScript the form must POST, so nothing typed lands in a URL.
  const form = page.locator("form:has(input[name='listing_id'])");
  await expect(form).toHaveAttribute("method", /post/i);
  await expect(form).toHaveAttribute("action", "/api/enquiries");
  await quote.click();
  await expect(page.getByLabel(/your name/i)).toBeVisible();
  await expect(page.getByLabel(/what needs doing/i)).toBeVisible();
  await expect(page.getByText(/pass these details/i)).toBeVisible();
  // Do not submit.
});

test("honesty: a fencer who isn't confirmed says so and never shows a contact block", async ({ page }) => {
  await page.goto("/services/fencing-contractor");
  await expect(page.getByText(/unclaimed/i)).toHaveCount(0);
  const others = page.locator("section", { has: page.getByRole("heading", { name: "Other fencers in the area, not confirmed yet" }) });
  const row = others.locator("a[href^='/services/listing/']").first();
  if ((await row.count()) === 0) test.skip(true, "nobody unconfirmed on this deploy");
  await row.click();
  await expect(page).toHaveURL(/\/services\/listing\//);
  await expect(page.getByText(/made this page from public information/i)).toBeVisible();
  await expect(page.getByText(/sign in to see contact/i)).toHaveCount(0);
  await expect(page.getByText(/from the people who run this site/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Is this you? Manage this profile" })).toBeVisible();
});

// On a database without the fencing tables these bounce to the existing forms.
test("post a fencing job, and add yourself: open without signing in", async ({ page }) => {
  for (const [path, button, old] of [
    ["/post/fencing-job", "Show me the best three", /\/signin\?next=|\/post\/service\/request/],
    ["/post/work", "Fencing", /\/signin\?next=|\/post\/service\/request/],
    ["/post/worker", "Add me", /\/signin\?next=|\/post\/service\/offering/],
    ["/post/fencer", "Add me", /\/signin\?next=|\/post\/service\/offering/],
  ] as const) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    if (new URL(page.url()).pathname === path) await expect(page.getByRole("button", { name: button })).toBeVisible();
    else await expect(page, path).toHaveURL(old);
  }
  // Do not submit.
});

// Without the fencing tables the forms bounce on, as above, so either is right.
test("the QR addresses on order inserts open the right form, tagged", async ({ page }) => {
  for (const [short, form] of [
    ["/job", /\/post\/fencing-job\?.*utm_source=order_insert|\/post\/service\/request|\/signin\?next=/],
    ["/fencer", /\/post\/fencer\?.*utm_source=order_insert|\/post\/service\/offering|\/signin\?next=/],
  ] as const) {
    expect((await page.goto(short))?.status(), short).toBe(200);
    await expect(page, short).toHaveURL(form);
  }
});

test("a made-up job link leads nowhere", async ({ page }) => {
  expect((await page.goto("/j/AAAAAAAAAAAA"))?.status()).toBe(404);
});

test("staff fencing jobs: sign-in when live, sample numbers only on a draft", async ({ page }) => {
  await page.goto("/dashboard/admin/fencing-jobs");
  if (/\/signin\?next=/.test(page.url())) return;
  await expect(page.getByText(/sample numbers for the draft/i)).toBeVisible();
});

test("phone menu: one row", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  expect((await page.locator("header").boundingBox())!.height).toBeLessThanOrEqual(64);
  await page.locator("header summary").click();
  await expect(page.locator("header details").getByRole("link", { name: "Find a fencer" })).toBeVisible();
});

test("honesty: the footer says some entries were found online", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByText(/were found online and were not posted by the business/i)).toBeVisible();
  await expect(page.getByText(/user-submitted and reflect/i)).toHaveCount(0);
});

test("search: a typo postcode is explained and kept out of the index", async ({ page }) => {
  const res = await page.goto("/services/fencing-contractor?postcode=abc");
  expect(res?.status()).toBe(200);
  await expect(page.getByText(/postcodes are numbers/i)).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("share cards: pages carry Open Graph tags and the card image loads", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /fencing contractor/i);
  const image = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(image).toBeTruthy();
  const res = await request.get(new URL(image!).pathname + new URL(image!).search);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/png");
});

test("regional landing page renders", async ({ page }) => {
  await page.goto("/services/fencing-contractor");
  const regionNav = page.getByRole("navigation", { name: /browse by region/i });
  if (!(await regionNav.isVisible())) test.skip(true, "single region only");
  const href = await regionNav.getByRole("link").first().getAttribute("href");
  const res = await page.goto(href!);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: / in /i })).toBeVisible();
});

test("public pages are honest when empty, and unknown slugs 404", async ({ page }) => {
  for (const path of ["/jobs", "/freight", "/sale", "/services", "/guides/orange-fencing", "/enquiries/thanks?o=invalid"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const body = await page.textContent("body");
    expect(body ?? "", path).not.toMatch(/application error|internal server error/i);
  }
  for (const path of ["/sale/no-such-listing-0000", "/services/listing/no-such-listing-0000", "/services/fencing-contractor/nowhere-xx"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test("guarded pages bounce anonymous visitors to sign-in", async ({ page }) => {
  for (const path of [
    "/dashboard/admin/enquiries",
    "/dashboard/admin/daryl",
    "/dashboard/admin/contractor-outreach",
    "/dashboard/admin/demand",
    "/dashboard/admin/sales-upload",
    "/dashboard/directory/add",
    "/post/sale",
    "/post/service/request",
  ]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/signin\?next=/);
  }
});

test("crawler rails: robots and sitemap", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/sitemap/i);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("/services");
});

test("other sites can't show our pages inside theirs", async ({ direct }) => {
  for (const path of ["/", "/signin", "/post/fencing-job"]) {
    const headers = (await direct.get(path)).headers();
    expect(headers["content-security-policy"] ?? "", path).toContain("frame-ancestors 'self'");
    expect(headers["x-frame-options"], path).toBe("SAMEORIGIN");
  }
});

test("a migrated contractor URL redirects instead of 404", async ({ direct }) => {
  // Set SMOKE_LEGACY_SLUG to an old slug that carries canonical_listing_id;
  // production's is the Boundary Builders row migrated on 6 Sep 2026.
  const slug = process.env.SMOKE_LEGACY_SLUG ?? (process.env.SMOKE_BASE_URL ? "" : "boundary-builders-farm-fencing-2820-LST-QVBYD9EJ");
  if (!slug) test.skip(true, "no legacy slug for this target");
  const res = await direct.get(`/services/listing/${slug}`, { maxRedirects: 0 });
  expect([301, 302, 307, 308]).toContain(res.status());
  expect(res.headers()["location"] ?? "").toMatch(/\/services\/listing\//);
});

test("emailed one-click links answer with a visible page, never a silent redirect", async ({ direct }) => {
  // Bad tokens only: a real token would be a write path. GET must not redirect
  // or change anything; it shows why nothing happened.
  for (const path of ["/unsubscribe", "/unsubscribe?t=not-a-token", "/listings/00000000-0000-0000-0000-000000000000/renew?t=not-a-token"]) {
    const res = await direct.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(400);
    const html = await res.text();
    expect(html, path).toMatch(/isn&#39;t valid|isn't valid/);
    expect(html, path).toContain('name="robots" content="noindex"');
  }
});

test("a made-up calendar link or business to fix leads nowhere", async ({ page }) => {
  for (const path of ["/c/AAAAAAAAAAAA", "/fix/no-such-business"]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});
