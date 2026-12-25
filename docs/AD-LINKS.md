# Ad and post links

Every link we pay for or post ourselves carries tags, so
`/dashboard/admin/analytics` ("Where people came from") and the Monday email
show what worked. Facebook group posts: see `FACEBOOK-KIT.md`.

## Google Ads

Put this once in the campaign's **Final URL suffix**. Every ad, sitelink and
keyword in the campaign is then tagged, and the ads use the plain addresses.

```
utm_source=google&utm_medium=cpc&utm_campaign=connections_nsw
```

| Someone searching for | Send them to |
|---|---|
| A fencer | `https://www.outbackconnections.com.au/post/fencing-job` |
| Any other rural help | `https://www.outbackconnections.com.au/post/work` |
| Work | `https://www.outbackconnections.com.au/post/worker` |

A Google ad with no tags still counts as `google / cpc` (`lib/visit-sources.ts`).

## Facebook

| Use | Link |
|---|---|
| Paid ad, needs help | `https://www.outbackconnections.com.au/post/work?utm_source=facebook&utm_medium=paid&utm_campaign=connections_jobs` |
| Paid ad, wants work | `https://www.outbackconnections.com.au/post/worker?utm_source=facebook&utm_medium=paid&utm_campaign=connections_workers` |
| Josh's own posts, needs help | `https://www.outbackconnections.com.au/post/work?utm_source=facebook&utm_medium=josh_organic&utm_campaign=connections_jobs` |
| Josh's own posts, wants work | `https://www.outbackconnections.com.au/post/worker?utm_source=facebook&utm_medium=josh_organic&utm_campaign=connections_workers` |

## Telling Google which ads worked

No Google code runs on the site. The ad account's Google tag (AW-11322115515) is
shared with the shop. It collects emails, phone numbers and addresses typed on
the page by itself, and sends visits to the shop's Analytics (G-DJR87Q2VVS).
Instead:

1. Someone taps a Google ad. `components/AdOk.tsx` asks if we can tell Google
   when it works.
2. If they say yes and then post a job, ask for a quote or add themselves,
   `lib/ad-results.ts` saves one row in `ad_results`.
3. Rows with no `sent_at` go to Google Ads as an offline click conversion, with
   `id` as the order ID, then `sent_at` is set.

People who say no, or don't answer, still show in our own numbers. So Google Ads
will count fewer results than we do.

### Switching it on

1. Run `supabase/migrations/20261226090000_ad_results.sql`.
2. Make one Google Ads conversion action, type "import from clicks", named
   "Connections result", **not** primary. The shop's campaigns bid on sales
   only, and this must not change that. Point the Connections campaign at it by
   itself.
3. Set `NEXT_PUBLIC_AD_RESULTS=on` in Vercel (Production) and redeploy.
4. Schedule step 3 above daily. Google won't take the first upload until 4 to 6
   hours after the conversion action is made.
