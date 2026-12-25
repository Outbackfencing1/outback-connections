# AGENTS.md — rules for anyone (human or model) working on this repo

Outback Connections is a live site: https://www.outbackconnections.com.au.
Pushing to `main` deploys to production on Vercel. Several agents (Claude Code,
OpenAI Codex, GLM) and people commit here. These rules are the shared floor.

## What this product is (Sep 2026)

A rural business directory + outreach tool, run by Outback Fencing & Steel
Supplies (disclosed on every page). The live vertical is **Services**, mostly
fencing contractors in NSW, which feeds the wholesale outreach pipeline.
Jobs, Freight and For sale (livestock, hay, grain, machinery, gear) exist and are
hidden from navigation while empty. For sale is first-party only: nothing is
scraped into it, and the site never handles payment or takes a commission.
Architecture source of truth: `SPINE-BUILD.md`. Current state: `HANDOFF.md`.

## Non-negotiable product rules

1. **Honesty.** A row we found online is `data_source='scraped'`, listed as
   "not confirmed yet" in lists, says at the foot of its own page that we made
   it from public information and where from, and is never presented as posted
   by the business. The page states only what we know (`lib/seo.ts`): no made-up
   services, experience or availability. "Is this you? Manage this profile" and
   "Fix or remove it" sit at that foot, not on cards, and the word "unclaimed"
   is never shown to anyone (Josh, 22 Dec 2026). "Confirmed by the fencer" needs
   a `confirmed_fencers` row: they answered a farmer's job from their own link,
   or added themselves and our team said OK. Never set it from a scrape or an
   import, and never guess skills. Never write a third party's business
   through the public post form (that marks it owner-posted). Staff use
   `/dashboard/directory/add`; bulk goes through `/dashboard/admin/import`.
   Both call `ingest_scraped_business()`.
2. **Privacy.** Scraped phone/email live ONLY in private
   `listing_sources.raw_payload`. Never in `listings`/`businesses` contact
   columns (those are readable by signed-in users). Three exceptions:
   `confirmed_fencers.public_phone` (the fencer ticked to show it), and a
   farmer who posts a job (any kind) sees the mobile, or the landline when there's
   no mobile, of the three people picked for it, on their private `/j/` page, for
   90 days. That number is looked up each time, never copied, and never shown for a fencer who tapped "Don't show me" or
   is marked do-not-contact. Third, `published_contacts`: a number the business
   shows on its own website, matched there by us, linked to that page, and
   switched on by an admin. Most listed fencers are one person, so a number from
   a directory, a search or Facebook never counts.
   No tracking script from another company goes on the site, Google's included:
   the ad account's tag collects typed emails and phone numbers by itself
   (`docs/AD-LINKS.md`).
3. **Farmer data.** Quote requests (`listing_enquiries`) are a farmer's
   personal details given under consent for ONE business. Staff/admin-only,
   never public, never bulk-exported, purged after 12 months. The only
   public read is `business_response_stats()`: three counts for a live
   service offering, by design. The business's private contact (from
   `listing_sources.raw_payload`) is never sent to the farmer, except as rule 2
   says for a posted job. Jobs of every kind are in `fencing_jobs` (the name is
   older than the idea), service-role only. A farmer can put a job on the jobs
   board: everyone sees the work, town and timing; their first name and mobile go
   only to people with a page we've looked at, five a job, five a day each. We
   never text anyone, with one exception that is off: `lib/phone-check.ts` can
   text a code to someone adding themselves (needs `PHONE_CHECK=on` and Twilio).
   **Ratings** only come from the private page of a farmer whose job that person
   answered (`lib/job-ratings.ts`), and show once staff say OK. Reviews need a
   quote request we passed on (`lib/review-dealing.ts`). Never add a way to rate
   without a dealing.
4. **Structured data.** `JobPosting` JSON-LD only on first-party job ads.
   Nothing on scraped or syndicated rows. `LocalBusiness` is fine on
   directory rows.
5. **Claims are the retention mechanism.** Don't build automated re-sighting
   of scraped rows; the directory is refreshed on a calendar (first Monday
   monthly) via an idempotent re-import. A listed service profile has no end
   date until it's claimed or removed (`lib/listing-expiry.ts`); jobs, freight,
   things for sale and members' own ads still expire.
6. **Quarantine.** `ericka_sales_quotes` is a foreign app's table: never
   touch it. The fencing calculator and Shopify nav are out of scope.

## Engineering conventions

- **Schema:** raw SQL, one logical change per timestamped file in
  `supabase/migrations/` (`YYYYMMDDHHMMSS_name.sql`), applied to the live
  project via the Supabase MCP or CLI, and committed in the same change as
  the code that needs it. Include RLS in-file and a rollback note. Drafts go
  in `supabase/migrations/_drafts/` and are NOT applied.
- **Security:** RLS-first. Admin gating is server-side (`requireAdmin()` or
  `current_user_is_admin()`), never client-only. `SECURITY DEFINER`
  functions check admin internally. Service-role writes happen in server
  actions only (`lib/supabase/admin.ts`), never in client components.
- **Gate before push:** `npm test`, `npx tsc --noEmit`, `npm run lint`,
  `npm run build` all green, checked on their real exit codes (not a grep of
  their output). CI (`.github/workflows/ci.yml`) runs the same on every PR;
  `.github/workflows/smoke.yml` runs the read-only Playwright smoke against
  every Vercel deployment. Add a smoke check when you add a public page.
- **Never** commit `.env*`, scraped data under `data/`, or keys. Rotate
  anything that leaks.
- Prisma is vestigial; do not add Prisma usage. Supabase client only.
- Windows checkout: many files are CRLF. Don't reformat whole files.

## Coordination

- `git fetch` before starting; never assume a checkout is current.
- Codex/GLM work on `codex/*` branches via PRs. Claude Code commits to `main`
  directly when Josh has authorised it for the session.
- Record decisions and state in `HANDOFF.md` (not only in chat). If a PR is
  gated on a manual step (e.g. "run the SQL suite on a disposable branch"),
  say so in the PR body and in `HANDOFF.md`.
- Josh's standing decisions from 4 Jul 2026 (traction gate numbers, UTM
  discipline, 4:1 syndicated ratio, first-touch rule, monthly directory
  refresh, JSON-LD rule, claim Outback Fencing as listing #1) are in
  `HANDOFF.md` and are binding unless he changes them.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
