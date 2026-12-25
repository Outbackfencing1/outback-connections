# HANDOFF

Date: 2026-12-22 (previous: 2026-10-17)
Branch: `main`. Live: https://www.outbackconnections.com.au

Everything from the 6 Sep, 2 Oct, 10 Oct, and 17 Oct sessions is on `main` and deployed.
Pushing to `main` deploys production.

---

## 26 Dec 2026: which Google ads worked, tagged links, honest notices (branch `feat/ad-results-and-cookies`, NOT live)

Waiting on Josh to read the new wording. Off until `NEXT_PUBLIC_AD_RESULTS=on`.

- **Ad results** without any Google code on the site: how, why and the switch-on steps are in `docs/AD-LINKS.md`.
  The database step `20261226090000_ad_results.sql` is **not applied**.
- **Links**: one line for the Google campaign's Final URL suffix, plus Facebook links. An untagged Google ad now
  counts as `google / cpc`, not as a free Google visit.
- **Cookies and privacy notices** (v4): the old ones said "no analytics" and that we don't track pages, but the site has
  logged visits since June. Now they say what is logged. A strip under the header says they changed, because the
  privacy notice promises one for 14 days. If this goes live after 4 Jan, move `SHOW_UNTIL` in
  `components/NoticeUpdate.tsx`. The same promise includes an email to people who opted in to updates (2 on 26 Dec).
- **Decide:** `events` and `search_queries` keep IP addresses with no end date, and the notice says so. Suggest clearing
  the address and browser after 12 months.
- **Making the repo private** breaks the "View frozen snapshot" links on `/legal/archive`, which open GitHub. Serve those
  files from the site first.

---

## 25 Dec 2026: any rural job, a jobs board, workers of every trade, ratings (PR 41, live 25 Dec)

PR 41 carried PRs 33 and 39 with it, on Josh's "Put it live". Database steps are applied and filed under
their live versions (`20261225065006`, `065111`, `065145`).

- **`/post/work`**: any rural job, no account. 15 kinds of work (`lib/work-types.ts`). Fencing keeps
  `/post/fencing-job`. Get a quote on any page nobody runs, freight included, opens it with that business
  first: Text for a mobile, Call for a landline. No number at all: we say so and offer others.
- **Jobs board** (`/jobs`, `/jobs/take/<ref>`): a farmer puts a job up from their own job page.
- **`/post/worker`**: add yourself for any work, no account; ends on `/c/<token>` with the calendar and
  skills. Staff OK first, or a texted code once the phone check is switched on (`lib/phone-check.ts`).
- **Ratings** on the "Did the job get done?" form. Old one-tap vouches are gone, and a review now needs a
  quote request we passed on.
- **Distances** cover 329 NSW towns (was about 95 around Orange).

**Not tested:** a real phone, and the phone check against Twilio.

---

## 25 Dec 2026: listed profiles stay up, and a booked or free calendar (live 25 Dec with PR 41)

Josh: profiles stay on until claimed, show direct contact details, and once claimed the owner gets a
calendar so they can easily say when they're booked or available.

**What changed**
- **A page we made for a business** (`components/detail/ListedBusiness.tsx`): what they do and where,
  Get a quote, and a quiet foot with "Is this you? Manage this profile" and "Fix or remove it". No badge,
  no end date, no filler text. The auto-written descriptions are left in the database but not shown.
- **Get a quote now reaches the fencer.** For a fencer we hold a mobile for, it opens the short job
  form with them first, and the farmer texts them. Before, it only reached our own queue. Everyone
  else still gets the old form, which our team has to pass on by hand.
- **Fix or remove** (`/fix/<slug>`): no account. Taking a number or page down works straight away, up
  to three a day per connection, and hides the business from the People list too. Staff can put back
  exactly what was there (`apply_fix_request()` and `undo_fix_request()`).
- **Calendar** (`/c/<token>`): the owner taps a day or a week. No sign-in on that link. Farmers see
  "Next free: week of ...". After 30 days without a touch it says to ask instead. It also moves
  someone who is free soon up the best three, and someone booked for eight weeks down.
- **Their own published number** (`/dashboard/admin/listed-numbers`): checks whether the number we hold is
  on the business's own website. `/api/cron/check-listed-sites` looks hourly, keeps to each site's
  robots.txt, and only notes the answer. An admin then switches it on. Nothing is on by default.

**Database: applied 25 Dec** (`20261225021704`, `065006`, `065111`). Each has its undo at the top. The first one also puts back profiles that ran out.

**Not tested:** a real phone, and the website check against real websites.

**CI** now also clicks through the built site in a phone-sized browser (`screens` in `ci.yml`).

---

## 22 Dec 2026: post a fencing job, text the best three, one-row phone menu (live 25 Dec with PR 41)

Josh's brief: something a farmer trusts and can use on a phone in two minutes.
Fencing around Orange first. Free for everyone. Changed the same day: nobody
rings fencers, and we send no texts. (The first draft had a calling screen and
an SMS service; both are gone from this branch.)

**What changed**
- **Fencing page** (`components/browse/FencingBrowse.tsx`, `FencerLists.tsx`): confirmed fencers
  first as big cards (photos, skills, travel distance, finished jobs, call button). Everyone else
  is a plain list, "Other fencers in the area, not confirmed yet". Finished jobs move a card up.
- **Post a fencing job** (`/post/fencing-job`): need, postcode, metres, when. No sign-in. Shows the
  best three by skill, distance and activity (`rankFencers` in `lib/fencers.ts`). Each has a Text
  button that opens the farmer's own messages app with the job and a private link written.
- **Fencer's link** (`/j/<token>`): "I can do it", then a price or a time to ring. That confirms
  their profile. They can also add skills, distance, number and photos, say a job is finished, or
  ask not to be shown. An answer from the farmer's own phone or connection waits for our OK.
- **Afterwards:** the farmer's page (same address style, a different token) asks who did it, metres
  and cost. Only the farmer's word counts as a finished job.
- **Add yourself** (`/post/fencer`): skills, area, photos, phone. No account. Waits for our OK. A
  mobile we already list updates that listing.
- **Get the mesh and pickets priced:** emails Daryl the metres, place, name and number, with consent.
- **Five counts** on the dashboard and `/dashboard/admin/fencing-jobs`: started, posted, tapped
  Text, fencer replied, job done. We can see a tap, not whether the text was sent.
- **The "What are you posting?" page** leads with the two forms that need no account.
- **QR addresses for order inserts:** `/job` opens the job form and `/fencer` opens "add yourself",
  both tagged `order_insert` (`next.config.mjs`). Taken from PR 31, which this replaces.
- **"Unclaimed"** is gone from everything people read. The stored value `unclaimed` stays.
  Unconfirmed profiles end with "Listed from public information. Is this you?"
- **Phone menu** is one row (`components/MobileMenu.tsx`) and works without JavaScript.

**Private numbers, a rule change approved by Josh on 22 Dec:** a listed fencer's mobile (kept only in
`listing_sources.raw_payload`) is shown to a farmer who posts a job, for that job's three
fencers, confirmed or not, for 90 days. Never on public pages. Five jobs an hour per connection. AGENTS.md and the
privacy page say so.

**Previews run in practice mode** (`lib/practice-mode.ts`): made-up fencers labelled as samples, and
the new screens save and send nothing. Old quote forms on real pages there are real.

**Tables: on the live database since 22 Dec, approved by Josh.**
`20261222025750_confirmed_fencers.sql` and `20261222030959_fencing_jobs.sql`, checked to match what
ran. All five tables are empty and nothing on `main` uses them yet. Visitors can read
`confirmed_fencers` only; the other four are service-role only. **So merging this branch switches the
new screens on straight away**: there is no other step. Undo notes are at the top of each file.

**Done on the live database on 22 Dec, approved by Josh:** 238 active listings due to expire by
18 Jan got 90 more days (235 found online, 3 owner-posted). Nothing else was changed. The next
listing expires on 24 Mar 2027.

**Merged with the trust hotfix (PR 34) on 22 Dec, then the People page fixes (PR 35) and the 20-email limit (PR 36) on 23 Dec, and the sales queue, town search and guide (PR 37) on 24 Dec.** Where
they disagreed: `main` decides who counts as an owner, whose phone or email shows and when a page
points to an enquiry form; this branch decides the wording. Also:
- The best three now leave out anyone `outreachMarks()` finds: do not contact covers the same
  business on another site, and invalid or duplicate entries are out too.
- Deleting an account also removes a fencer's confirmation, number and photo files. "Don't show me"
  stays.
- `/profile/<id>` shows when a fencer has confirmed, and ends with "Is this you?" like a listing.
- The fencers page has PR 37's town search, and shows a business listed twice once. A confirmed
  fencer's listing always wins over its copy (`lib/fencer-duplicates.ts`).
- The phone menu is this branch's, now used up to 1024px wide.
- PR 37's "Claim free" link at the top of a listing is gone: "Is this you?" is at the bottom only.

**Tested:** unit tests, both migrations on a throwaway Postgres, who can read and write the live
tables, and the whole path in a browser against `scripts/fake-supabase`. Not tested: a real phone
opening its messages app, an email to Daryl, and saving a job in the live tables. Two older checks in
`scripts/fake-supabase/usability.spec.ts` fail because they expect the wording and hidden sections
from before 17 Oct; this branch didn't touch either page.

---

## 25 Dec 2026: record of the 5 Dec database change (from PR 31)

`20261205043554_guest_job_posts.sql` went on the live database on 5 Dec 2026 on Josh's OK, but its
file sat only in PR 31. It is filed here under its live version so the repo matches the database.
Nothing on `main` uses it: `guest_post_contacts` has 0 rows (25 Dec). PR 31 is closed; PR 33 posts
fencing jobs without an account and carries the short QR addresses.

If `guest_post_contacts` is ever used, `purge-auth-events` must also call
`purge_old_guest_post_contacts()` (12 months). Do not re-run this file.

---

## 22 Dec 2026: trust and renewal hotfix (live, PRs #34 and #35)

Built on `main`, separate from `feat/daryl-queue`. Josh approved all five SQL
changes and the release. All of it went live on 22 Dec 2026: `trust_1` to
`trust_3`, then the code (a341992), then `trust_4` and `trust_5`.

**Code**
- An unclaimed business's phone and email no longer reach any public page or
  structured data (rule 2). `publicBusinessContact()` in `lib/trust.ts` decides
  for listing cards, listing pages and structured data. It needs an actual owner
  (`claimed_by`), not just a status. Use it on any new page. `/profiles` and the
  profile section do their own owner check.
- Claiming needs a real check before a business changes hands. The claims page
  works the matches out itself; what the claimant sent is shown as "they typed".
- Deleting an account takes the owner's details off their business (all but its
  name and district), with their photo files and replies to reviews, and makes it
  claimable again. Customers' reviews of the business stay. All of that runs
  before the account goes and stops on an error, so it can be tried again. If the
  never-applied 20261019100000 columns are ever added, clear those there too.
- Imports, "Add directory entry" and the daily staff-post job leave out
  businesses marked do not contact, invalid or duplicate. Do not contact also
  covers the same name and postcode found on another site (in `trust_3`). A
  staff post for one of these, or for an entry that was taken down or is under
  review, comes off the site and is listed in the team email.
- Quote requests: a claimed business with no email on its listing is emailed at
  its owner's profile or confirmed sign-in address. If nothing was sent, the
  team's copy says "(forward)".
- Labels: no "available" on a business nobody has claimed, "ABN checked" only
  when the register confirmed it, and the gold badge is no longer shown to the
  public. Staff can still set the mark; it is internal.
- `/dashboard/admin/expiring` (staff): entries about to drop off or already
  gone. A person opens the source, ticks "I checked today", and the entry stays
  up another 180 days. "Couldn't confirm" leaves it to lapse. There is no
  "tick all" on purpose (rule 5). The rules are in `lib/directory-renewal.ts`.
  Businesses marked do not contact or invalid/duplicate never appear, and do
  not contact covers the same name and postcode on another site
  (`outreachMarks()` in `lib/directory-checks.ts`). A later
  import or re-add keeps the longer date. Checks don't count as outreach.
  On 22 Dec 2026 nothing is due before 24 Mar 2027 (the entries due by 18 Jan
  were extended that day, separately). About 132 have already dropped off.

**SQL.** In this order:
1. `20261222025709_trust_1_setup_tools.sql` — applied 22 Dec 2026
2. `20261222025730_trust_2_claim_abn_checks.sql` — applied 22 Dec 2026
3. `20261222025852_trust_3_refresh_rules.sql` — applied 22 Dec 2026
4. `20261222080032_trust_4_unclaimed_contacts.sql` — applied 22 Dec 2026, after
   the code
5. `20261222080906_trust_5_profile_list.sql` — applied 22 Dec 2026

After applying, the function bodies and grants on the live project were compared
with these files and match. Row counts did not change; one profile lost a false
"ABN checked" date. After `trust_4`, no unclaimed business has a phone or email
in the public columns, claimed businesses and member posts were unchanged, and
the trust summary answers for every unclaimed business. After `trust_5`, the ABN
filter on `/profiles` lists only register-confirmed ABNs, claimed businesses come
first, and no rows changed. All five were first run on a throwaway local Postgres
with the live column layout, not on a Supabase branch. `trust_4` replaces
`unclaimed_contact_privacy_raw_payload_only.sql` on `feat/daryl-queue`.

**Page follow-up** (PR #35, code only, live 23 Dec 2026 as ff58eb9)
- `/profiles`: a town or business name search also asks the database, so it
  finds entries past the first 200. Searches by skill or gear, and the
  earthmoving and bore filters, still only see the first 200; the function stops
  at 250, so real paging needs an SQL change.
- The tick box says "ABN checked", which is what `trust_5` filters on. An owner's
  unchecked ABN shows as "ABN on file".
- `list_trusted_profiles` returns a count of 1 for a business with no listing.
  The card ignores that number: an unclaimed business says "No active listing",
  and a claimed one says nothing, because its owner's own posts aren't counted.
- A profile with no live listing, or a job request, no longer points to an
  enquiry form it doesn't have.
- Job-request emails use the owner's profile or confirmed sign-in address when a
  claimed listing has no email, the same as quote requests (`lib/owner-email.ts`).
  Each owner gets one email per request, and never about their own. The limit of
  20 counts people emailed, not listings tried (`fix/request-email-limit`, after
  #35).
- Contact buttons wrap on narrow phones, and Tailwind now reads `lib/`, where
  the status dot colours are.

**Still open**
- `feat/daryl-queue` changes some of the same files and will need merging with
  this. `feat/orange-fencers` has it merged in.
- One follow-up on contact permissions is in the private review file
  (data/review-2026-12-22.md, not in git).
- The outreach workspace checks only the record in front of it. A business listed
  twice needs marking do not contact on both until it uses `outreachMarks()` too.
- An owner who blanks their phone or email in Settings doesn't blank it on their
  business (`updateTrustProfile` only copies filled-in values).
- The daily staff-post job doesn't look at flags or complaints on the staff post
  itself, only on the entry it would refresh. Same as before this change.
- "Confirm availability today" is hidden until the trust summary returns the
  date it sets.
- Two checks in `scripts/fake-supabase/usability.spec.ts` ("home sends empty
  sections to posting", "post hub says posting needs an account") describe older
  wording and fail on `main` too.

**Local page checks:** `scripts/fake-supabase/trust.spec.ts`.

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
