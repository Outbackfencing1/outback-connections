# Fake Supabase for page checks (local only)

A small stand-in for the Supabase API so a **built** page can be checked with
fake signed-in people (member, staff, admin). Fixture data and fake contacts
only; nothing talks to a hosted service, and results are never a hosted test.
`fencing.spec.ts` walks the whole fencing path (site on 3300) and
`practice.spec.ts` the draft preview (site on 3301).

```bash
node scripts/fake-supabase/build.mjs            # builds with made-up settings only
npx playwright test -c scripts/fake-supabase/playwright.config.ts
```
