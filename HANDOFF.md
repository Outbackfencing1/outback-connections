# HANDOFF

Date: 2026-12-05 (previous: 2026-10-17)
Branch: `main`. Live: https://www.outbackconnections.com.au

Everything from the 6 Sep, 2 Oct, 10 Oct, and 17 Oct sessions is on `main` and deployed.
Pushing to `main` deploys production. The 5 Dec work below is on a branch, not on `main`.

---

## 5 Dec 2026: ready for paid ads and QR order inserts (branch `ccr-ae5e761a-tmp4r7`, draft PR #31, NOT merged)

Goal (Josh): a farmer scans a QR code on a box insert and posts a fencing job
in under 60 seconds with no account. Paid ads land on the same form.

**Database: one migration applied, four drafts waiting.** On Josh's OK ("Yes,
apply all three"), `20261205090000_guest_job_posts.sql` was applied to
production on 5 Dec 2026 through the Supabase MCP (remote version
`20261205043554`, its apply time) and moved out of `_drafts/`. Checked after:
`guest_post_contacts` has RLS on and no anon/authenticated access, the purge
function is not executable by them, the `listing-photos` bucket is public with
a 2 MB cap and 3 image types, security advisors unchanged, 752 live listings.

The other two were NOT applied. A read-only review against live data before
applying found they would do harm as written (details under "Migrations").
They were revised, two new drafts were added, a second review found more, and
all four need Josh's OK again. `20261205110000_quick_post_contact_private.sql`
must be applied BEFORE this branch deploys, or every no-account post fails the
`listings_contact_required` check (the farmer sees an error; nothing leaks).
**The dedupe must be applied before 17 Dec 2026 17:45 UTC (end of Thu 17 Dec
AEDT)**: then its first duplicate's clock runs out and the migration aborts
(safe, but the dry run must be redone).

Applied file vs remote version: the MCP records a migration under its apply
time, so `20261205090000_guest_job_posts.sql` shows as `20261205043554` in
`supabase migration list`. Same migration; don't re-apply it.

### What the branch does

1. **No-account posting.** Signed out, `/post/service/request` (fencing by
   default) and `/post/job?direction=hiring` show `QuickJobForm`: first name,
   mobile (AU, validated), postcode, description, optional email, up to 3
   photos. Spam: honeypot + 3-second time trap, 3 posts per IP per hour and 3
   per mobile per day (fail open if the count query errors), invisible
   Turnstile when keys are set (fails open on a Cloudflare outage, closed if
   only one key is set). Server action `app/post/quick-actions.ts`.
   Listing then publishes; `/post/posted` says "Posted — contractors will
   contact you"; help@ gets an email; the poster gets a copy if they gave an
   email. Signed in, the old full forms are unchanged.
   - Farmer data: the listing row carries NO contact column. Anon holds
     column SELECT on `listings.contact_phone`/`contact_email` (granted 17 Oct,
     `20261017064007`), so a mobile written there is readable with the public
     API key whatever the page shows. Name/mobile/email/IP/consent go only in
     the new private `guest_post_contacts` table (service role only, purged
     after 12 months by the existing cron). The detail pages read the mobile
     from there on the server and show it to signed-in viewers only
     (`lib/guest-contact.ts`, `isQuickPost()`); JSON-LD never includes it. The
     IP is stored only if it parses as one (`lib/request-ip.ts`). The row
     builders (`quickListingInsert`, `quickPublishPatch` in
     `lib/guest-post.ts`) are tested to carry no mobile, email or surname.
   - Quote requests on a no-account post go to help@ marked "(forward)": a
     person forwards them. The admin enquiries page shows the poster's private
     mobile/email from `guest_post_contacts` (staff only). After `/post/claim`
     the owner can edit the job and leave Email and Phone blank to keep the
     mobile private; anything typed there is saved and shown instead.
   - Photos go in a public `listing-photos` bucket and are only shown from
     that bucket's URL. The server keeps only the parts needed to draw the
     image (`lib/strip-image-metadata.ts`, an allowlist per format), so
     EXIF/GPS, XMP, C2PA, text and unknown chunks go. A file that isn't a
     well-formed still image of its declared type (animated WebP included) is
     dropped, not uploaded.
   - Optional account: a signed 30-day link ("Create an account to manage
     this job") -> `/post/claim` moves the job onto the new account. Never
     forced. Needs `URL_SIGNING_SECRET`.
2. **QR short links.** `/job` -> the fencing form, `/fencer` -> the new
   contractor door `/for-contractors`. Both 307 and add
   `utm_source=order_insert&utm_medium=qr` (a printed URL's own utm_ tags win;
   other params are dropped).
3. **UTM capture.** `UtmCapture` keeps first-touch utm_ tags in
   sessionStorage; they are saved on job posts (`listings.metadata.utm`, guest
   and signed-in) and on contractor sign-ups (`user_profiles.signup_utm`, new
   column in the guest-post draft) plus a `signup`/`job_posted` analytics event.
4. **Conversions.** `ConversionEvent` fires GA4 `generate_lead` / `sign_up` and
   Meta `Lead` / `CompleteRegistration` on `/post/posted` and
   `/for-contractors/welcome` (new accounts only) IF gtag/fbq are on the page.
   The site loads no tags today and the cookies page promises none without
   consent, so these do nothing until Josh adds GA4/Meta behind a banner.
5. **Fencing-first homepage.** H1 "Need a fencer? Post your job free — no
   account, no fees."; primary CTA to the no-account form, secondary "Fencing
   contractor? Get jobs free" to `/for-contractors`; only "contractors listed"
   and "postcodes covered" (no "new this week"); doors, tags and boards with
   0 live listings are hidden (home, /jobs and /sale sidebars); "Post in under
   a minute" everywhere; the "Two-Sided Work & Skills Board" pill is gone.
6. **One source of truth for counts** (`lib/category-counts.ts`). Each live
   row counts on the board for its KIND, whatever its category, rural filter
   on services only, paged past PostgREST's 1,000-row cap, one 60s cache.
   Why the numbers disagreed: 752 was every live row; one scraped `job` row
   (DNW Livestock Services) is filed under a services category, so /jobs
   listed 4 while its sidebar counted 3. Tests: `tests/site-counts.test.ts`.
7. **SEO.** Each public board sets its own title, description and share card
   (`socialMeta`): /, /jobs, /sale, /freight, /about, /faq, /profiles, the two
   post forms, /for-contractors. Robots decision: `/post/service/request` and
   `/post/job` are crawlable, canonical and in the sitemap (they are the
   pages a farmer searching for a fencer should land on, and they have their
   own content). `/post/posted`, `/post/claim` and `/for-contractors/welcome`
   are `noindex` but NOT blocked in robots.txt, because a crawler has to be
   able to fetch a page to see its noindex. robots.txt is unchanged.
8. **Directory cleanup: dry run only.** Report: `docs/DIRECTORY-DEDUPE-2026-12.md`.
   24 duplicates in 22 groups to merge into the most complete row (old URLs
   redirect, 308), 5 older closed rows and 1 business re-pointed so no link
   points at a hidden row, 5 kept rows given a duplicate's later expiry, WNS
   Contracting hidden, 0 rows without a contact
   method, 45 rows on a staff-only worklist (non-fencing, pool/glass, location
   contradictions, shared phones, wrong kind). Plus a trigger that refuses a
   NEW directory row whose phone is already on a live contractor listing in
   the same category (when it refuses the adopt-staff-posts cron, the cron
   now holds that staff post for a person). Found on the
   way: `regions.lga` is wrong for several postcodes (2800 -> "Dubbo"), and
   the description builder falls back to it, which is how Terence Kelly got
   "based in Dubbo". Not fixed here; needs Josh's call.
9. **Smoke.** `tests/e2e/smoke.spec.ts` covers the hero doors, `/job` and
   `/fencer`, both no-account forms (fields, honeypot, indexable), the
   contractor door, the confirmation/claim pages (noindex, bad tokens) and
   per-board share cards. `/post/service/request` left the "guarded pages"
   list because it no longer needs an account.

### Migrations

| File | What | State / dry run (5 Dec) |
|---|---|---|
| `20261205090000_guest_job_posts.sql` | `guest_post_contacts` (private), purge function, `listing-photos` bucket, `user_profiles.signup_utm` | **APPLIED** 5 Dec (remote `20261205043554`). 0 existing rows changed |
| `_drafts/20261205110000_quick_post_contact_private.sql` | widens `listings_contact_required` for first-party `posted_via = 'quick_form'` rows only | Draft, needs OK; **must go before deploy**. 0 of 1,029 rows fail the new check. SQL test: `supabase/tests/listings_contact_required.sql` (disposable database only) |
| `_drafts/20261205100000_directory_dedupe_dec2026.sql` | merges, re-points, expiry, WNS hide | Draft, needs OK; **apply before 17 Dec 17:45 UTC**. 24 businesses merged, 1 business + 5 listings re-pointed, 5 kept rows' expiry extended, 24 + 2 listings hidden, 2 businesses hidden; 752 -> 726 live |
| `_drafts/20261205100200_listing_review_flags.sql` | staff-only worklist table + the 45 rows | Draft, needs OK. +1 table, 45 rows (active or expired; all 45 active today), 0 existing rows change |
| `_drafts/20261205100500_contractor_phone_guard.sql` | `phone_key()`, index, AFTER INSERT trigger | Draft, needs OK. 0 rows change; staff-post exemption covers 0 rows; adopt cron has 0 candidates today |

Why the first dedupe and guard drafts were not applied (pre-apply review):

- Dedupe wrote the 45 review notes into `listings.metadata`, which anon can
  read through the API, and some notes are worked out from private scraped
  phones. Now a staff-only table (RLS: `current_user_is_staff()`).
- Dedupe left 4 closed rows and 1 business pointing at rows it hides; the
  redirect follows one hop to a live row only, so their links would break.
  Now re-pointed, with the old target kept in `metadata.dedupe_repoint`.
- Dedupe's updates didn't check their row counts. Each now raises (and rolls
  everything back) unless it changed exactly the dry-run number.
- The guard would have blocked the daily adopt-staff-posts cron (it writes an
  inactive `listing_sources` row with the staff post's phone, and re-files a
  staff post that clashes with itself). Now skips inactive source rows and
  staff members' own public-form posts; only 02/03/04/07/08 numbers count.

What the second review (5 Dec, before asking Josh again) changed:

- **Contact check had a NULL hole.** `metadata->>'posted_via' = 'quick_form'`
  is NULL when the key is missing, and a CHECK passes on NULL, so every
  first-party row without the key could have skipped the contact rule. Now
  `metadata @> '{"posted_via":"quick_form"}'`, which is never NULL.
- **Dedupe:** a fifth re-point (a West Shear staff post two hops from a hidden
  row); kept rows take a duplicate's later expiry (5 rows), or the business
  would drop out months early; the first check also needs unexpired rows and
  unmerged businesses; the apply deadline above.
- **Flags:** count active or expired rows, since one flagged row expires on
  17 Dec.
- **Guard:** the staff-post exemption matches the cron exactly (active only);
  when a third live row has the phone, the cron now holds the staff post
  instead of failing daily (`duplicatePhoneHoldReason()`); the header now says
  the guard would have missed the Sunset Fencing 1300 duplicate and doesn't
  lock.
- **Code:** the photo stripper switched from a blocklist to an allowlist (PNG
  `caBX`/`zxIf`, WebP `C2PA` and a non-JFIF JPEG APP0 were getting through);
  new tests for the row builders, the mobile reveal rule, the edit form and
  the IP parser.

To renew a kept row later, re-add it under the kept row's own source platform
and name. A re-add under a hidden duplicate's key finds the hidden row and
leaves it alone ('preserved_moderation'). For PTP (LST-PFQQENF4) that's
platform "public directory" (yellow_pages), not "web".

When a draft is applied, move it out of `_drafts/` into `supabase/migrations/`
in the same commit, as AGENTS.md requires.

### Found on the way (pre-existing on `main`, NOT changed here; Josh's call)

- **Scraped phones readable by anyone.** 361 live scraped listings carry a
  phone in `listings.contact_phone`, and anon has column SELECT on it
  (`20261017064007`). AGENTS.md rule 2 says scraped phones live only in
  `listing_sources.raw_payload`. Pages hide them; the public API doesn't.
  The same grant exposes the contact on 7 first-party posts and every member
  post. Fix needs a migration (revoke the column grant, move scraped phones)
  and a check of every anon read path.
- **Two repo migrations never applied to prod:** `20261018171500` and
  `20261019100000`.
- **Signed-in users can execute** `run_seo_hygiene_backfill`,
  `_seed_verified_regional_vendor` and `run_populate_empty_categories`.
- **`regions.lga` gives the wrong town** for several postcodes (above).

### Known gaps

- Search alerts have no confirm-your-email step.
- Magic links go by email only (no SMS provider).
- The import preview doesn't warn about a duplicate phone yet; the guard
  only stops it on write, and the bulk import counts that row as failed
  without saying why.
- The guard doesn't lock: two people adding the same business in the same
  second could both get through.
- The member edit form needs a 30-character description; the quick form
  takes 20. A claimed quick post with a short description must be lengthened
  before its first edit saves.

---

## 17 Oct 2026: Complete Rural Marketplace, Two-Sided Work & Skills Board, Two-Sided Livestock/Harvest/Gear Marketplace & Forecasting Warehouse (`main`)

Josh's direction (17 Oct): turn Outback Connections into a one-stop rural marketplace and work board before pushing his 3M/month Facebook reach to it:
1. **Always-On Navigation & Interactive Homepage Hub (`components/Header.tsx`, `components/Footer.tsx`, `components/home/RuralMarketplaceHub.tsx`, `app/page.tsx`):**
   - Header and Footer now always show `Services`, `Work & Skills` (`/jobs`), `Livestock & Harvest` (`/sale`), `Freight` (`/freight`), `List your skills` (`/post/job?direction=available_for_work`), and `Post a listing` (`/post`).
   - Homepage features an interactive two-door **Rural Marketplace Hub** with direct search forms & 1-click filter pills for the Work & Skills Board (`direction`, `ticket`, `postcode`) and Livestock, Harvest & Gear (`side`, `sub_category`, `postcode`), plus all four active pillars (`Services`, `Work & Skills`, `Livestock, Harvest & Gear`, `Freight & Backloads`).
   - `getRecentListings()` on `/` prioritises claimed/first-party and regional (`postcode >= 2300`) listings over scraped suburban Sydney (`2000–2249`) entries.
2. **Day-1 Posting (`ACCOUNT_AGE_REQUIREMENT_HOURS = 0` in `lib/posting.ts`):**
   - Removed the 24-hour new-account waiting period so verified users coming from Facebook can post their skills, jobs, livestock, hay, grain, or freight immediately on signup.
3. **Two-Sided Work & Skills Board (`lib/work-board.ts`, `/jobs`, `/post/job`, `job_details`):**
   - `job_details` supports both `direction = 'hiring'` (`listings.side = 'demand'`) and `direction = 'available_for_work'` (`listings.side = 'supply'`).
   - Drivers, header/machine operators, station hands, shearers, and fencers can list their skills, structured tickets (`WORKER_TICKETS`: MC/HC/HR licence, header/harvester, tractor/GPS, excavator/dozer, loader/telehandler, ChemCert, livestock/dogs, fencing, shearing, welding/mechanic, White Card, own ute/tools, self-contained camp), travel radius, experience, and hourly/daily rate via `/post/job?direction=available_for_work`.
   - `/jobs` filters by side (`All` | `Workers & operators available` | `Jobs hiring`), role category, 1-click ticket/licence pills, postcode, and pay type.
   - `JobPosting` JSON-LD is strictly emitted only on real hiring vacancies (`direction !== 'available_for_work'`).
4. **Two-Sided Livestock, Harvest & Gear Marketplace (`lib/sale.ts`, `/sale`, `/post/sale`, `CloseListingForm.tsx`, `edit/page.tsx`, `edit/actions.ts`):**
   - Supports both **For Sale (Available)** (`listings.side = 'supply'`) and **Wanted to Buy (Chasing)** (`listings.side = 'demand'`) across creating, editing, browsing, and detail views.
   - Added `sub_category` (`COMMODITY_GROUPS`: cattle steers/heifers/cows & calves/bulls, sheep ewes/lambs/wethers, lucerne/wheaten/oaten/pasture hay, silage, wheat, barley, oats, canola, sorghum, pulses, tractors, headers, hay gear, earthmoving, fencing steel) and `harvest_season` / breed specs, plus 1-click commodity chips on `/sale`.
   - When a seller marks a `for_sale` listing as sold (`reason = 'matched'`) in `/dashboard/listings`, `CloseListingForm` captures optional final `sold_price` and `sold_quantity` and stamps `sale_details.sold_at`, `sold_price_cents`, and `sold_quantity`.
5. **Market Intelligence & Forecasting Warehouse (`/dashboard/admin/demand`, `admin_market_intelligence`, `ForecastCsvExport.tsx`, `docs/FACEBOOK-KIT.md`):**
   - Migrations `20261017110000_work_board_and_marketplace_forecasting.sql` and `20261017123000_forecasting_wanted_and_search_signals.sql` add the schema columns, indexes, job categories (`mechanic-welder`, `agronomy-spraying`), `listings.featured_until`, and `public.admin_market_intelligence(p_months)`.
   - `/dashboard/admin/demand` displays regional & monthly commodity/livestock `For Sale` vs `Wanted to Buy` counts & volumes, cleared sold volume, and average unit prices alongside Work & Skills Board supply vs. hiring demand, ticket availability, **Live search signals** (aggregating non-bot `search_queries` by vertical, ticket/commodity/vehicle filter, region, and zero-result gaps), and 1-click CSV exports.
   - **Applied to live (`csisezoohgfrpjrhkmls`) on 17 Oct 2026** alongside `20261010120000_human_traffic_definition.sql` and deployed to `main`.

---

## 10 Oct 2026: "human" traffic numbers made trustworthy (branch `claude/launch-ready`)

A read-only check of the searches the traction gate counted as human found
almost all of them were crawlers sending frozen desktop browser strings, our
own agents (Vercel MCP fetches, the Claude browser pane), Google's crawler
phone, and our own testing. None came from a phone. The gate number was not
usable for the conversion-or-distribution decision. This branch fixes how it
is measured. It does not change the gate targets.

**Human, before:** the user agent did not match a list of crawler names.

**Human, now (verified):** all three of
1. The user agent passes `lib/bot-detect.ts`. On top of the old list it flags
   our agents, `GoogleOther`, pre-2010 Gecko builds, and desktop Chrome or
   Firefox older than `MIN_CURRENT_BROWSER_MAJOR` (140, over a year old).
   Phones are never version-checked, because old Android phones and Samsung
   Internet run older Chrome versions.
2. The same daily session (hash of ip + browser + day, as before) sent a
   `human_ping`: `components/HumanPing.tsx` (root layout) posts to
   `/api/visit` once per page, on the first real tap, click, key, mouse move
   or wheel. It never fires for `navigator.webdriver` browsers (our
   Playwright smoke) or for scripted events. It uses no cookie, no storage
   and no third party.
3. The session isn't internal: no staff or admin account was signed in
   during it, and the browser doesn't carry `oc_internal`. `/api/visit` sets
   that cookie the first time it sees a signed-in staff/admin account, so
   Josh's and Ali's browsers stay out of the count after signing out. Only
   staff browsers ever get it. To exclude another device, sign in on it once.

Also new:
- **Where visitors come from.** The first ping of a visit from outside the
  site stores `entry`, `referrer` (host name only, never the full URL),
  `utm_source` / `utm_medium` / `utm_campaign` (cleaned: no emails or phone
  numbers) and `landing` (first path segment) in `events.properties`. The
  ping skips this when the browser sends Global Privacy Control or Do Not
  Track. Shown as "Where people came from" on `/dashboard/admin/analytics`
  and in the Monday digest. Jess's `utm_source=facebook&utm_medium=jess_organic`
  links will show up there.
- **Trade-pricing clicks.** Both `TradeOfferCard` buttons go through
  `/go/trade`. It logs `trade_cta_click` and 302s to a fixed store URL with
  the same UTM tags as before, and never redirects to a URL it is given. `/go/`
  is in robots.txt and the links are `nofollow`.
- The gate block and the digest also show what was left out: searches whose
  browser never ran the script, and searches from our team. Contact reveals
  now leave out staff accounts.

Migration `20261010120000_human_traffic_definition.sql` adds
`public.is_bot_user_agent()` (the SQL twin of `lib/bot-detect.ts`; a test
fails if they drift), re-flags `is_bot` on stored rows with it, and
redefines `admin_gate_metrics()`. Rollback is in the file header and is exact.
**Applied to live (`csisezoohgfrpjrhkmls`) on 17 Oct 2026.**

To ship, in order:
1. ~~Two-way schema proof~~ **Done 10 Oct** (Claude, inside one
   transaction on live that ended in ROLLBACK, so nothing persisted):
   migration applied cleanly; `admin_gate_metrics(8)` returned the old keys
   (`gate`, `weeks`) plus `verified_since`, so the deployed page keeps
   working; human searches 7d 192 -> 0 (no pings yet), 67 unverified, 8
   internal; documented rollback brought the payload back byte-identical
   (same md5) and the is_bot counts back exactly (events 1700, searches
   1238). Afterwards `is_bot_user_agent` did not exist on live.
2. ~~Apply the migration to live (MCP or CLI), then merge the PR.~~ **Done 17 Oct.**
3. After deploy, open the live site on a phone, tap once, and check that a
   `human_ping` row arrives (`select created_at, properties from events where
   event_type = 'human_ping' order by created_at desc limit 5`).

Expect the gate to read 0 at first. Weeks before the first ping can't be
verified, and that is the honest reading. Give it two or three weeks before
judging the gate.

Decision for Josh: the cookies notice (`/cookies`) says "No analytics … we
don't track which pages you visit". That was already loose, since the server
has logged listing views and searches since June. This branch adds the
referring site and campaign tags. Draft wording is in the PR body. Legal copy
is versioned (`/legal/archive`), so it is left for you to approve.

Follow-ups, not done here: `admin_demand_by_region()` (the digest's "asked for,
nobody listed") still uses the user-agent rule only, which is better after the
re-flag but not verified. Bump `MIN_CURRENT_BROWSER_MAJOR` about 13 a year (with
a migration that updates `is_bot_user_agent` and re-runs the backfill).

## 10 Oct 2026: safe PRs merged, smoke back on, honesty + SEO pass (branch `claude/launch-ready`)

Merged to `main` (squash) and deployed, each checked READY with smoke green
on the production deploy and no runtime errors after:
- **#24** (2b92791) smoke never records traces on authenticated runs. Then the
  Smoke workflow was **re-enabled** (it had been paused since 5 Oct after a
  trace leaked the bypass secret; the secret was rotated then). Prod smoke
  7 passed / 1 skipped.
- **#21** (bd58b7a) renew/unsubscribe confirm before acting. Its gate: smoke
  on its own preview with its own spec, 8/8 green; Codex had approved.
  **Still to do (Josh):** one real renewal and one real unsubscribe on test
  records, per the PR's gate 3.
- **#25** (8ff5c68) quote form POSTs to `/api/enquiries` without JS. Live
  check: listing pages render `<form action="/api/enquiries" method="post">`.
- **#27** conflicted with #25 only in this file. Resolved locally
  (c6038ea, kept both entries), pushed by Josh, smoke green on its preview,
  merged as fd20007.

All of the following ships as one branch, `claude/launch-ready` (the
earlier `claude/site-truth-pass` / PR #29 and `claude/human-traffic-definition`
were rebased into it after #27's squash merge). It has:
- Outreach page 500 fix ported unchanged from #26 (`lib/outreach-statuses.ts`).
  #26's clean-up hardening and #28 stay open for a decision: the clean-up
  backlog finished on its own on 9 Oct.
- Copy truth pass: footer (Unclaimed entries were found online), About (no
  "three pillars"/"no scraping"; where entries come from; how quotes reach
  unclaimed businesses), JSON-LD provider = the business, Organization and
  site descriptions, "Added" not "Posted" on scraped/imported rows
  (`postedVerb()`), "Claim it free" -> sign-up with next=, a no-legal-
  complaint "fix or remove my business" email route, and /report no longer
  promises acknowledgements or auto-hiding the code doesn't do.
- SEO: empty or filtered category pages and the hidden /jobs, /freight,
  /sale are noindex,follow (`browseRobots()`; a failed count never
  noindexes); sitemap lists only categories with live rows; auth pages
  noindex.
- Search: `checkPostcodeInput()` (typos explained, not searched); a full
  postcode shows "N in 2800 · M around <region>".
- eslint ignores `.claude/**` (nested agent worktrees broke local lint).

Live data changes made 10 Oct (SQL via MCP, at Josh's request):
- Claim approved: Outback Fencing & Steel Supplies (claim by
  clipgun@outbackfencingsupplies.com.au, reviewer Josh via `approve_claim`).
  The listing has no contact email yet, so quotes still go to the team inbox
  until Josh adds one on the listing.
- Test quote ENQ-PN7WB3BW sent through the live form on that listing: row
  saved, Resend accepted the team email (no `[email]` errors). Marked `spam`
  with a note so the gate doesn't count it.
- Re-categorised 8 non-fencers out of fencing-contractor and fixed the
  "is a fencing contractor" wording in their descriptions:
  - Earthworks: MAC Earthmoving, NJ Jagoe, Archgate Building & Bobcat.
  - Rural supplies: Australian Concrete Fence Posts.
  - Other rural service: Aztec Hire, Hough Hire, Coast'n Country
    Scaffolding, Geoffrey Pollack Bricklaying.

  **The 2 Nov refresh will revert these** if the import file still lists
  them as fencing contractors: `ingest_scraped_business()` resets
  `category_id` and the description on unclaimed rows. Drop them from the
  fencing import, or correct their category in the file.
- Duplicate West Shear Rural Contracting: LST-LKC3B9YD closed with
  `canonical_listing_id` pointing to LST-KUHQSLHW (308 redirect checked);
  its business is marked `duplicate` with `canonical_business_id`.
- PRs #26, #17 and #28 were closed with notes. Their branches are kept.

**Not touched, needs Josh or a lawyer:** Privacy/Terms still say "Working
draft", and Terms 8 claims intermediary safe harbour ("Listings are
authored... by users") although 300 entries were written by us. The
"UNCLAIMED -- it was not posted" sentence in every scraped description
comes from `ingest_scraped_business()`; changing it needs a migration and a
re-write of existing rows.

Audit note (10 Oct): the gate's "human" numbers are mostly bots and our own
agents (one crawler, outdated browser strings, "Vercel MCP Fetch"); about
11 plausible human searches in 7 days and none on a phone. A separate
session is fixing `lib/bot-detect.ts` and adding referrer/UTM capture.

## 6 Oct 2026: marketplace usability repairs (branch `ccr-marketplace-usability`, draft PR, not merged)

- Browse cards (`ListingCard`): on phones the title gets its own lines and
  badges wrap below; long or unbroken names wrap. The category page header
  ("Post in this category") wraps too. Measured with the real CSS on a local
  build (`scripts/fake-supabase/cards.spec.ts`): main scrolled sideways to
  855px at 320 and 390px wide; now page width equals viewport at 320, 390
  and 1280. Detail pages use the same header pattern and weren't changed or
  measured here.
- Logged-out "Request a service" keeps `?category=` through sign-in
  (`signInHref()`); off-site `next` values still fall back to /dashboard.
- 404 shows Jobs/Freight/For sale only when they have listings (the header
  nav's rule). Home's jobs card goes to /jobs only when it has listings,
  else /post/job.
- Copy: posting says it needs a free account; the post hub says asking a
  listed business for a quote doesn't (quote requests need no sign-in).
- `scripts/fake-supabase/` is also added by the clean-up PR; this branch's
  `server.mjs` is a superset (adds browse fixtures). Take this one if both merge.

## 5 Oct 2026: quote form works without JavaScript (branch `claude/project-thread-9407ck`)

The "Get a quote" form had no `method`, so if JavaScript failed the browser
submitted it as a GET: the farmer's name, phone, email and message went into
the URL (history, logs) and nothing was saved. Now the form POSTs to
`/api/enquiries`, which calls the same `submitEnquiry()` action and 303s back
to the listing with only `?enquiry=sent&ref=ENQ-…` or an error code
(`lib/enquiry-fallback.ts`). The form opens with `<details>`, so it works with
JS off too. Tests: `tests/enquiry-fallback.test.ts`; the smoke now checks the
form's method and action. No migration.

## 4 Oct 2026: the staff-post clean-up was failing; fixed (branch `ccr-a7a02618-x1gnjy`)

Live check (read-only) before the fix: the 2 and 3 Oct runs of
`/api/cron/adopt-staff-posts` created 53 unclaimed copies but could not close
a single original. `listings_contact_required` needs a phone, email OR
source_url, and the close cleared both contacts on rows with no source_url.
So 92 staff posts were still live as owner-posted with phone/email readable by
any signed-in user, 53 of those contractors showed twice in the directory,
and 40 closed rows (38 from 6 Sep + 2 held) still held contact. The 9 "found
on its official website" rows also failed the record builder every day (that
platform needs a page URL), and the dry run never ran the builder, so it
couldn't show either failure.

Fixed, no migration:
- Closing an original now sets `source_url` (the new row's attribution URL;
  a web search for held rows) when it clears phone/email.
- `planStaffPost()` (lib, tested) runs the screen AND the record builder, for
  both the dry run and the real run. Google Maps / own-website posts with no
  page URL are filed as "found online" (web search). State comes from the
  row, then the description, then the postcode. Anything the builder still
  rejects is held, never left live.
- Held rows have phone/email moved to a private `listing_sources` row
  (`source_platform='staff_post'`, admin read) and cleared; a held row is
  never picked up again, so a person's call sticks.
- Each run also sweeps closed staff posts that still carry phone/email (the
  40 above) the same way.
- Quote requests on an adopted original move to the new row.
- **After deploy:** hit `/api/cron/adopt-staff-posts?dry=1&k=<CRON_SECRET>`
  (expect ~92 adopt, ~0 hold, 40 to clear), then let the 7:30am run go, or
  call it once without `dry`. Re-ingest is idempotent, so the 53 existing
  copies are updated, not duplicated.

Also in this branch: `safeNextPath` refuses any control character (`/\t/evil.com`
resolved off-site after sign-in); the two public legal-concern forms get a
honeypot and a loose hourly cap (3 per email, 20 overall, refusals point to
help@); staff see a warning on the job, freight and for-sale forms (those
stay open to them for Outback Fencing's own ads). The renew and unsubscribe
links now land on a confirm page and act only on POST (mail scanners that
prefetch links can't renew or unsubscribe), and every outcome is a visible
page (the dashboard never read `?renew=`). The unsubscribe endpoint accepts
RFC 8058 one-click POSTs, but no email sends `List-Unsubscribe` /
`List-Unsubscribe-Post` headers and nothing issues unsubscribe tokens yet:
add both (DKIM covering the headers) before any marketing email goes out.
PR #21 merge gate (Josh, 4 Oct): Codex approves, smoke green on the PR
preview (needs `VERCEL_AUTOMATION_BYPASS_SECRET` in GitHub Actions), and one
real unsubscribe + one real renewal on test records after deploy. Left for later: `CRON_SECRET` is accepted as `?k=` (lands in
logs; kept because Josh triggers dry runs from a browser); a staff account's
own real business would still be re-filed as unclaimed (only admins are
exempt; needs a decision on how to mark staff-owned businesses).

## 2 Oct 2026: staff posts through the public form get re-filed daily

Between 7 Sep and 1 Oct Ali added 94 fencing contractors (great volume) but
through the PUBLIC "post a listing" form, so every row was owner-posted
(`data_source='manual'`): no Unclaimed badge, no source, phone/email in the
signed-in-readable columns, no business record to claim, Ali as the owner.
Farmer enquiries on them still went to the team (no business = unclaimed
path), so no farmer data leaked.

Fix (branch `fix/adopt-staff-posts`, no migration):

- `/post/service/offering` now redirects staff and directory contributors
  (not admins) to `/dashboard/directory/add?from=post`, page and server
  action both, with a plain-English note on arrival.
- `/api/cron/adopt-staff-posts` (daily 21:30 UTC = 7:30am AEST) re-files
  any such row through the same path as the quick-add page
  (`buildDirectoryRecord` + `ingest_scraped_business`), closes the
  original with `canonical_listing_id` so its URL 301s, and nulls its
  contact columns. Rows that fail the screen in
  `lib/staff-post-adoption.ts` (place-name titles, off-topic trades) are
  closed, not deleted, and listed in the team email. `?dry=1&k=<secret>`
  shows the plan.
- Dry run against the live 94 (public fields only): 92 publish, 2 held
  ("Seven Hills NSW", "Dubbo Scaffolding").

## What Outback Connections is now (the Aug–Sep 2026 pivot)

A **rural business directory + staff outreach tool**, run by Outback Fencing &
Steel Supplies (disclosed on every page). The live vertical is **Services**:
fencing contractors across NSW, which feed the wholesale pipeline (clip-gun
and trade pricing). Jobs and Freight exist but are empty and, as of this
session, hidden from navigation and the sitemap while empty.

This replaced the "generic rural jobs/freight platform, parked" framing of the
July handoff. It is money-first aligned: the directory is the lead source, the
claim flow is the retention mechanism, and the trade offer on fencing pages is
the revenue message.

## Live numbers, 6 Sep 2026 (after this session)

| Measure | Value |
|---|---|
| Active directory listings (Services) | 53 (52 fencing contractors + Outback Fencing) |
| Businesses / claimed | 58 / 0 |
| Live job ads / freight listings | 0 / 0 |
| Human searches with a filter, last 7 days | 26 (gate target 25/week) |
| Claims last 30 days / first-party posts last 30 days | 0 / 0 (targets 5 / 10) |
| Crawler share of browse loads, last 30 days | 40% |
| Contact reveals, last 30 days | 36 |

Read live at `/dashboard/admin/analytics` (new "Traction gate" block, humans only).

## What happened between the handoffs

- **14 Aug (Codex, PR #16, merged, deployed):** contractor outreach workspace
  at `/dashboard/admin/contractor-outreach`, `/claim/[businessId]`, Next.js 16
  + `proxy.ts`, three migrations (outreach tables + RPC, safe vertical
  reclassification in ingest, contact columns hidden from anon). 18 fencing
  contractors ingested properly.
- **14 Aug (Codex, PR #17, OPEN, unmerged):** `/dashboard/outreach` team
  tracker + outreach-only access for Jess and Daryl, two more migrations.
  Its own release gate: run `supabase/tests/outreach_access_and_suppression.sql`
  on a disposable Supabase branch first. **Needs Josh's decision on who does
  outreach before it's worth finishing.**
- **26 Aug–4 Sep (staff):** 39 fencing contractors hand-entered through the
  PUBLIC post form (the only path they had), so the site treated them as
  owner-posted: contact block, LocalBusiness JSON-LD, 30-day expiry, no
  business record, not claimable. Fixed this session (below).
- Farm Hand ad expired 8 Jul, never renewed. Pilot-5 scraped jobs expired
  mid-Aug. Adzuna never configured. Outreach table was empty (unused).

## This session (6 Sep 2026, Claude, autonomous per Josh's "no rules")

### Data (applied to prod, atomic, verified)
1. **39 hand-entered contractors migrated.** 34 re-ingested via
   `ingest_scraped_business()` as scraped/unclaimed rows with business records
   (Facebook / Yellow Pages / TrueLocal / own website / web attribution; phone +
   email private in `listing_sources.raw_payload`; 60-day expiry to 5 Nov).
   5 were duplicates of 14 Aug rows and were closed pointing at them. All 39
   originals closed (`status='closed'`, `canonical_listing_id` set); old URLs
   301 to the new rows. 0 manual rows remain active.
2. **Outback Fencing & Steel Supplies directory entry created** (listing
   `c2f877ed-…`, business `0e402f26-…`, category `rural-supplies`, unclaimed)
   so Josh can claim it through the real flow (decision 7, 4 Jul).
3. `user_profiles.directory_contributor = true` for the staff account that was
   adding contractors (the outbackfencingsupplies.com.au user, not admin).

### Migrations (all applied)
| File | What |
|---|---|
| `20260906020000_ingest_platform_labels` | Ingest wording: "we found listed on Facebook / on its official website / online" instead of raw slugs; "is a fencing contractor" from the category label. |
| `20260906030000_directory_contributor_flag` | `user_profiles.directory_contributor` (service-role-only to set; grants only the quick-add page). |
| `20260906040000_services_supply_categories` | Promoted from `_drafts`: rural-supplies, produce-stock-feed, farm-machinery-dealer, fodder-hay. |
| `20260906050000_analytics_bot_flag_and_gate_metrics` | `is_bot` on `events` + `search_queries` (backfilled from user agents); `admin_gate_metrics(p_weeks)`. |
| `20260906060000_function_execute_privileges` + `…061000_…_public` | Closed the default-privilege gap: service-role-only RPCs and trigger functions no longer callable by anon/authenticated via PostgREST; admin RPCs revoked from anon only; default privileges no longer grant anon EXECUTE on new functions. |
| `20260906070000_enquiries_and_claim_polish` | `listing_enquiries` + `purge_old_enquiries()`; `approve_claim` v3 (claimed provenance + boilerplate strip); `admin_gate_metrics` v2 (enquiries); fencing label. |
| `20260906080000_admin_demand_by_region` | `admin_demand_by_region(p_months)` planning report (aggregate only). |
| `20260906090000_staff_role` | `user_profiles.is_staff`, `current_user_is_staff()`, staff read policies, outreach view + RPCs re-pointed. |
| `20260906100000_enquiry_outcomes` | `listing_enquiries.followup_sent_at/outcome/outcome_at`; `business_response_stats(listing)`. |
| `20260906110000_for_sale_vertical` | kind `for_sale`, vertical `sale`, pillar `sale` + 8 categories, `sale_details` with RLS. |
| `20260906120000_sales_by_postcode` | `sales_by_postcode_monthly` (aggregate, staff read) + demand report v3 with sales columns and coverage. |
| `20260906130000_review_fixes` | `sale` allowed on events/search_queries; `business_response_stats` only for live offerings; demand report v4 (Sydney months, grouped joins). |

### Code (local commits, unpushed)
- **Staff quick-add** `/dashboard/directory/add` (admins + contributors): one
  business through the same preview + ingest RPCs as bulk import. Search-URL
  fallback when no page URL, flagged `metadata.source_url_kind=search` so the
  detail page says "Find the original listing on Facebook". Nudge on the
  public "Offer a service" form; card on the dashboard; admin nav link.
- **Trade offer card** (`components/detail/TradeOfferCard.tsx`) on fencing
  listings and the claim page. Disclosed as the operator's own offer; links to
  the clipgun product + store with UTM `trade_cta`.
- **One-click claim-invite email** in the outreach workspace ("Send invite
  email"): Resend from the Connections address, reply-to help@, 14-day
  cooldown per business, logged as `emailed` / `invite_sent`. Copy in
  `lib/claim-invite-email.ts` includes a reply-"remove" opt-out.
- **Empty verticals hidden**: Jobs/Freight nav links and sitemap entries only
  when they have live rows; honest "nothing listed yet" states; home freight
  card becomes "Post freight" while empty.
- **Analytics**: `lib/analytics.ts` flags crawlers and sets a daily
  pseudonymous `session_id` (hash of ip + UA + date, no cookie); analytics
  page shows the traction gate week by week.
- **Directory expiry digest**: renewal cron emails `NOTIFICATION_TO` once per
  row, 7 days before a scraped entry expires (owners still get their 3-day
  renewal mail; scraped rows are excluded from that loop now).
- **Account deletions** now write the `account_deletions` audit row.
- **Prisma removed** (schema, client, deps, postinstall).
- **CI** (`.github/workflows/ci.yml`: tsc, lint, build, migration-name check),
  `AGENTS.md` (rules for every agent/person), PR template, README rewrite.
- Old-slug 301s on the services detail page via `canonical_listing_id`.
- **CSV upload** on the bulk import page (spreadsheet headers like name / town /
  postcode / found_on / phone / email accepted; rows with problems listed and
  skipped). `lib/directory-records.ts` is the one definition of a staff entry,
  shared by quick-add, CSV and the tests.
- **Regional landing pages** `/services/[category]/[region]` (e.g.
  `/services/fencing-contractor/orange-nsw`) from the `regions` table; "By
  region" chips on category pages; sitemap emits them.
- **Tests**: vitest, 17 unit tests over the pure libs; `npm test` in CI.
- **Farmer enquiries ("Get a quote")** on every service listing, no account
  needed: honeypot, 5/hour per IP, consent recorded, farmer PII admin-only and
  purged after 12 months. Team emailed on every enquiry; a claimed business
  with a confirmed email is emailed directly; unclaimed rows are forwarded by
  a person from `/dashboard/admin/enquiries` (shows the contractor's private
  contact, admin only). The contractor's contact never goes to the farmer.
  Enquiries count in the gate metrics. Privacy notice updated.
- **Claim polish**: on approval the claimant's rows become
  `data_source='claimed'` (with the consent version they accepted at signup)
  and the "UNCLAIMED directory listing" boilerplate is stripped.
- **Home page FencingFinder**: postcode box straight to the fencing
  directory plus the regions that actually have contractors, and "Post the
  fencing job" for farmers who don't want to pick. Category label is now
  "Fencing contractor".
- **Job requests without the wait**: `/post/service/request` (demand side)
  skips the 24h account-age rule; `?category=fencing-contractor` preselects
  with farmer copy. After posting, claimed businesses with a confirmed email
  in the same region (then state) are emailed, capped at 20. Unclaimed rows
  are never auto-emailed.
- **Staff role for Ali** (`user_profiles.is_staff`, migration 20260906090000):
  outreach workspace, enquiry queue, directory add, bulk import, analytics and
  demand reports. Not moderation, lockdown, flags, duplicate accounts,
  incidents or claim approval (those stay admin, checked directly in SQL and
  the app). Ali's account is switched on. She signs in with her existing
  account and sees "Staff" tools on the dashboard.
- **Trust badges** ("Claimed", "ABN verified") on cards and the detail page;
  footer no longer links to empty verticals.
- **Facebook kit** (`docs/FACEBOOK-KIT.md`): post templates + UTM links for
  advertising the contractors by region, the "post a fencing job" door, and a
  contractor-facing claim post.
- **Reputation loop** (migration 20260906100000): a week after a forwarded
  enquiry the farmer gets one email with three signed one-click answers
  (`/enquiries/outcome`); listings show "Responded to N of M quote requests
  farmers told us about" via `business_response_stats()` (aggregate only,
  anon-callable by design). No free-text reviews. Needs `URL_SIGNING_SECRET`
  in Vercel (the renewal cron already uses it).
- **Monday digest** (`/api/cron/weekly-digest`, Sunday 21:00 UTC = Monday 7am
  AEST, to `NOTIFICATION_TO`): gate numbers, last-7-days deltas, the enquiry
  queue with anything waiting over 48 hours, directory health, and the demand
  gaps. `?dry=1&k=CRON_SECRET` previews it. Formatter in `lib/weekly-digest.ts`
  (tested).
- **For sale vertical** (migration 20260906110000): listing kind `for_sale`,
  vertical `sale`, categories pillar `sale` (livestock, hay & fodder, grain &
  stock feed, machinery, vehicles & trailers, fencing & steel, water &
  irrigation, other), `sale_details` (price in cents + price type, quantity +
  unit, condition, pickup/delivery, sold_at). `/post/sale`, `/sale` browse
  with category filter, `/sale/[slug]` detail, owner edit, header/footer/
  sitemap wiring (hidden while empty), post hub card, home hero link. First
  party only; no payment, no commission; contact details sign-in gated like
  everything else. `lib/sale.ts` price helpers are tested.
- **Forecasting join** (migration 20260906120000): `sales_by_postcode_monthly`
  (aggregate orders + revenue per postcode per month, staff read) fed by
  `/dashboard/admin/sales-upload`, which takes the raw Shopify "Export
  orders" CSV or an aggregated sheet and collapses it in the browser (no
  names, emails or order ids are sent). The demand report now shows sales
  next to demand by region and by month, with green rows where farmers ask
  but nothing has sold. Shopify's own analytics can produce the same numbers
  (ShopifyQL: `FROM sales SHOW orders, net_sales GROUP BY shipping_postal_code
  TIMESERIES month`). **Sync cron built** (`/api/cron/shopify-sales-sync`,
  Sunday 20:00 UTC, before the digest): env-gated on `SHOPIFY_STORE_DOMAIN`
  + `SHOPIFY_ADMIN_TOKEN` (Admin API token with `read_reports`); returns
  `not_configured` until set; `?dry=1&k=CRON_SECRET` fetches and parses
  without writing. Untested against a real token: run the dry mode first.
- **Code review pass (evening):** ten-angle review of the day's diff found
  and fixed: `events`/`search_queries` vertical checks rejected `sale` (all
  for-sale analytics were silently dropped); follow-up email timed from
  submission instead of forwarding, now its own cron
  (`/api/cron/enquiry-followups`, daily) with a consent cut-off; one-click
  outcome links now land on a confirm page so mail scanners can't answer;
  cron routes fail closed in production without `CRON_SECRET`
  (`lib/cron-auth.ts`); PostgREST 1000-row caps replaced with counts;
  legal-concern links know `/sale`; sale price capped at $20M (int4);
  Shopify CSV zips with a leading apostrophe; demand months bucketed in
  Australia/Sydney with grouped joins; digest gap labels sanitised; shared
  `escapeHtml`, `listingHref`, `formatAud`, `upsertSalesRows`. Skipped on
  purpose: consolidating the nine inline staff gates onto
  `getStaffAccess()` (safe as-is; do it when PR #17's access model lands).
- **Local defect review (evening):** ran the production build locally
  (`.claude/launch.json` → `prod-build` on :3100; needs the public
  Supabase URL + anon key in `.env.local`, no service role) and curled all
  21 public/guarded pages: every one answered as designed. Fixed what the
  pass found: category page `<title>` was the raw slug ("fencing
  contractor"), now the pluralised label ("Fencing contractors") with a real
  description; no page emitted `<link rel="canonical">`, so
  `?postcode=` filters were duplicate URLs to crawlers, now every public
  page has one; empty-state grammar on /sale and /jobs. Smoke suite 7/7 on
  the local build. Note for anyone running it locally: the legacy-slug
  redirect and the admin pages need `SUPABASE_SERVICE_ROLE_KEY`, which
  stays off this machine.
- **Smoke tests on every deploy** (`tests/e2e/smoke.spec.ts`, Playwright):
  read-only checks of the farmer path on a real URL: home finder, category
  page, region chip, listing detail with the quote door, unclaimed honesty
  (notice shown, no contact block, operator offer disclosed), empty verticals
  not broken, staff/admin pages bounce to sign-in, robots + sitemap, old-slug
  redirect. `.github/workflows/smoke.yml` runs it against each Vercel
  deployment URL (`deployment_status` event) and on demand; locally
  `npm run test:e2e` (optionally `SMOKE_BASE_URL=…`). Never submits a form.
  Its user agent says HeadlessChrome so analytics counts it as a crawler.
- **Demand by region** (`/dashboard/admin/demand`, `admin_demand_by_region()`):
  quote requests + job requests + located human searches per region and
  category against live supply, monthly totals, and the gaps (demand, no
  supply). This is the planning view Josh asked for; it fills as enquiries
  and requests arrive.

Gate at end of session: `npm test` (28 unit tests), `npx tsc --noEmit`,
`npm run lint` 0 errors, `npm run build` all pass. The smoke suite passed
against production except for the two pages that don't exist there until
the next push (`/sale`, `/dashboard/admin/sales-upload`), which is expected.

## Josh's actions, in order

1. **Push** (`git push origin main`), watch the Vercel build go READY.
2. **Claim Outback Fencing** through the real UI: sign in as admin →
   `/services/rural-supplies` → the Outback Fencing listing → "Claim it" →
   `/dashboard/admin/claims` → approve. Screenshot each step: that's the
   invite-campaign how-to asset. Register the free `ABR_GUID` the same
   afternoon and run ABN verification on it.
3. **Supabase Auth dashboard:** turn on leaked-password protection (still the
   only WARN the advisors can't clear from SQL).
4. **Vercel env:** `FROM_EMAIL=Outback Connections <help@outbackconnections.com.au>`
   (Resend DNS was verified 4 Jul). Redeploy.
5. **Vercel Web Analytics:** enable it on the project (it's off, so UTM
   attribution for Jess's Facebook push has nowhere to land).
5b. **Shopify token (optional, replaces the monthly CSV upload):** in Shopify
   admin create a custom app with the `read_reports` scope, then set
   `SHOPIFY_STORE_DOMAIN` (the myshopify.com domain) and
   `SHOPIFY_ADMIN_TOKEN` in Vercel and hit
   `/api/cron/shopify-sales-sync?dry=1&k=CRON_SECRET` to check it parses.
6. **Decide PR #17** (who does outreach: Ali only via admin, or Jess + Daryl
   with scoped access). If yes, its release gate is a disposable Supabase
   branch run of the SQL suite, then apply, merge, deploy, grant.
7. Tell Ali: use **Add a directory entry** (dashboard card), never "Post a
   listing", for businesses that aren't ours. See `docs/OUTREACH-RUNBOOK.md`.
8. **Ali owns the enquiry queue and outreach** (she has staff access now).
   Walk her through `docs/OUTREACH-RUNBOOK.md` once; the queue is
   `/dashboard/admin/enquiries`, mirrored to the help@ inbox.
9. **Jess posts from `docs/FACEBOOK-KIT.md`**, one region at a time, only
   regions with contractors listed, always with the UTM link.

## Decisions locked 4 Jul 2026 (Josh, binding, unchanged)

1. Traction gate = 25 organic human searches/week + 5 claim submissions +
   10 first-party posts within 30 days of Jess's FB push. Now readable at
   `/dashboard/admin/analytics`. Diagnosis on a miss: searches-without-claims
   = claim-flow problem; claims-without-posts = posting friction; nothing =
   distribution didn't land.
2. UTM discipline: every link Jess posts carries
   `utm_source=facebook&utm_medium=jess_organic`.
3. Syndicated ratio (Adzuna) < 4× first-party jobs, enforced in code. Moot
   while Jobs is empty.
4. First-touch rule for the NSW list: stores get the clip-gun pitch first;
   contractors/services/farms get the claim invite; nobody gets two cold asks.
5. Directory freshness = calendar, not code: first Monday monthly, re-run the
   ingest (idempotent). No automated re-sighting. The new 7-day expiry digest
   is a reminder, not automation.
6. JSON-LD rule: JobPosting only on first-party job ads.
7. Claim Outback Fencing as listing #1 (entry now exists; claim is yours).

## The long game (Josh, 6 Sep): useful for thousands, then worldwide, 10k daily users

Farmers stay free forever and the "no lead fees" promise on the home page is
kept. Revenue comes from businesses and aggregate data, in this order:
Outback Fencing's own supply sales via the disclosed trade offer (now);
featured/boosted business listings once a region + category has competition;
a paid verified/pro business profile (ABN badge, photos, service area,
enquiry routing, their own enquiry stats); aggregate demand data, never PII.
Growth is region by region, category by category, seeding before promoting.
Every enquiry on an unclaimed row is a claim pitch; every claimed business
shares its own page. Country packs (`country_code`, `regions`) make NZ/US
config, not rewrites. The demand-by-region report is the forecasting tool;
next step is correlating it with Shopify orders by postcode.

## Next sprint candidates (not started)

- Scrape more fencing contractors across NSW with `scripts/scrape-rural-directory.mjs`
  + `scripts/filter-scraped-types.mjs` (spends Outscraper credits; confirm budget),
  then CSV/JSON import. Regional pages fill themselves as rows arrive.
- Tests for `lib/adzuna.ts` ratio logic and `lib/signed-tokens.ts` (need env
  stubs); a Playwright smoke test of the claim flow once the first claim exists.
- Branch protection on `main` requiring the CI check (GitHub settings).
- Vercel Web Analytics events for `trade_cta` clicks once analytics is enabled.
- The outback-ops frozen branch `cba4056` is still waiting for its
  independent review (other repo).

## Email sender

Transactional mail still sends from `support@outbackfencingsupplies.com.au`
until `FROM_EMAIL` is switched (action 4). Reply-to and site copy already say
`help@outbackconnections.com.au`.

## Resume order

1. `AGENTS.md` — the rules.
2. `SPINE-BUILD.md` — architecture + gate status.
3. This file.
4. `docs/OUTREACH-RUNBOOK.md` — how staff use the directory + outreach tools.

`PLAN-MARKETPLACE.md`, `PLAN.md`, `docs/JOBS-INGESTION-PLAN.md` are historical.
