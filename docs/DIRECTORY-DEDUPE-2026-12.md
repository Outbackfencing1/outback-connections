# Directory cleanup, December 2026 — dry-run report

Read-only checks on the live database, 5 Dec 2026. **Nothing here has been applied.**
The SQL is in `supabase/migrations/_drafts/` (revised twice on 5 Dec after two
read-only reviews against live data; the revised drafts need Josh's OK again).

**Apply the dedupe before 17 Dec 2026 17:45 UTC (Fri 18 Dec 04:45 AEDT), in
practice by the end of Thu 17 Dec.** Then the first duplicate's clock runs out
(LST-QJZWVVR5), the migration's first check counts 23 instead of 24, and the
whole migration aborts. Nothing would be half-applied, but the dry run would
have to be redone.

- `20261205100000_directory_dedupe_dec2026.sql` — merges, re-points, WNS hide
- `20261205100200_listing_review_flags.sql` — the staff-only worklist (45 rows)
- `20261205100500_contractor_phone_guard.sql` — stops new duplicate phones

What the review changed, and why:

- The flags no longer go in `listings.metadata`. Anyone with the public API key
  can read that column, and some notes are worked out from private scraped
  phones. They go in a new staff-only table instead.
- The first draft would have left 4 older closed rows and 1 business pointing
  at a row it hides. The revised draft re-points them at the kept row, so every
  chain stays one hop long.
- The guard would have blocked the daily adopt-staff-posts cron. The revised
  guard skips inactive source rows and a staff member's own public-form post.

The second review changed:

- A fifth re-point. LST-WV7NDWQQ (a West Shear staff post the cron re-filed)
  points at LST-LKC3B9YD, the closed West Shear row, which points at the row
  being hidden. Both now point straight at the kept row.
- A kept row takes its group's latest expiry when a duplicate would have
  outlived it (5 rows). Without that, hiding a duplicate that runs to October
  2027 behind a kept row that expires in January would drop the business 9
  months early, and the redirects into it would stop.
- The first check also requires every row to be unexpired and neither business
  to be merged already, so it aborts rather than merging stale data.
- The flags count rows that are active or expired, so a row that expires
  before the migration runs is still flagged (one flagged row expires on 17
  Dec).
- The guard's staff-post exemption now matches the cron exactly (active rows
  only). When a third live row has the phone, the guard refuses the cron's
  ingest; the cron now holds that post for a person instead of failing on it
  every day.

Phone numbers are not shown. "Same phone" means the two numbers give the
same digits key (`phoneKey()` in `lib/au-mobile.ts`).

## Summary

| Change | Rows |
|---|---|
| Duplicate listings hidden and pointed at the kept row (old URL redirects, 308 permanent) | 24, in 22 groups |
| Their businesses marked `merged` into the kept business | 24 |
| Older closed rows that pointed at a hidden row (or at a row that points at one), re-pointed at the kept row | 5 |
| Kept rows given a duplicate's later expiry | 5 (PFQQENF4, FFUALBRV, N5Y4ZMUR, JDPYWNRY, E4KPGHVD) |
| Business that pointed at a merged business, re-pointed at the kept business | 1 |
| WNS Contracting listings hidden | 2 (+2 businesses hidden) |
| Listings with no contact method | 0 (every live row has a phone or an email) |
| Listings flagged for a person to check (still live) | 45 |
| Live listings | 752 now, 726 after |

Nothing is hard-deleted. A hidden row keeps its data and a note of its old
status, so each step can be undone (rollback SQL is in the draft's header).
Each step checks it changed exactly the expected number of rows; if not, the
whole migration rolls back and nothing changes.

## Re-points (so no link points at a hidden row)

| Pointed at (hidden) | Now points at (kept) | What it is |
|---|---|---|
| LST-KUHQSLHW | LST-DLXAG2D5 | LST-LKC3B9YD, a closed directory row |
| LST-LKC3B9YD (closed, re-pointed above) | LST-DLXAG2D5 | LST-WV7NDWQQ, a staff post the cron re-filed |
| LST-BBKTHHEP | LST-5BZBZUU5 | LST-PQ32GEP6, a closed first-party row |
| LST-5TLSBHRH | LST-FFUALBRV | LST-PBZ59ZK4, a closed first-party row |
| LST-P5KFZKCM | LST-EA483HA4 | LST-TX2T779Z, a closed first-party row |
| BIZ-FPDL4SNS (West Shear, merged) | BIZ-5EX8B35D (West Shear, kept) | BIZ-5HLTNYFL, an earlier merged business |

The redirect follows one hop, and only to a live row, so without these the
five closed rows' old links would stop redirecting. After this every chain is
one hop long.

## Merges (kept row first)

The kept row is the most complete: claimed first, then one with a farmer
enquiry, a claim, an email on file, a website, an office location, outreach
history, and last the oldest URL.

| Business | Keep | Hide | Why these are one business |
|---|---|---|---|
| Sunset Fencing (Bathurst) | LST-5BZBZUU5 | LST-BBKTHHEP, LST-NEH6P9XK | Same name and town; first two share a phone. The Robin Hill row has a different number, kept privately on the hidden row |
| Strathaven Rural Contracting | LST-FGGCUEY8 | LST-9QG8VJ5W | Same name, phone, postcode |
| Terry Richey Fencing Contractor | LST-6VLC5PNP | LST-Y9N5RH8Y | Same name, phone, postcode |
| Thompson's Fencing | LST-WMS2FRDR | LST-PZDVENNJ | Same name, phone, postcode |
| R & L Harvey (two names) | LST-38NHQ4Q4 | LST-XEU2JVDL | Same phone, Orange 2800; kept row has the email |
| Arngil Fencing | LST-N5Y4ZMUR | LST-QTSCFTJH | Same name, phone, postcode |
| Speedline Fencing | LST-7ZA983V6 | LST-2ASNC5BM | Same phone, "Pty Ltd" variant |
| SMH Valley Fencing | LST-JM5AEYS9 | LST-3775AAF6 | Same phone and town |
| Telfer Rural | LST-FMMKWMZL | LST-DV9PSD77 | Same phone and town |
| Dunn & Farrugia | LST-FFUALBRV | LST-5TLSBHRH | Same phone and town |
| J Lucas Fencing & Welding | LST-EA483HA4 | LST-P5KFZKCM | Same phone; kept row has the email |
| Sunline Fencing | LST-E4KPGHVD | LST-E67Z6PTV | Same phone, Maclean / Swan Creek |
| ACM Platinum | LST-US2NVAAV | LST-2RQ233MR | Same phone; kept row has a farmer enquiry |
| Timberwood | LST-FRT4AEMU | LST-6VJZ9YNA | Same phone; kept row has the email |
| Osborne Fencing | LST-VE7KJDPD | LST-QJZWVVR5 | Same name and phone, Exeter / Bundanoon |
| Frank's Fencing | LST-5MYZWGZ5 | LST-3AYUJXBR | Same phone; kept row has the email |
| West Shear Rural Contracting | LST-DLXAG2D5 | LST-KUHQSLHW | Same name, phone, postcode |
| Straight Up Rural Fencing | LST-ETWXAJNU | LST-K7HNCP3C | Same name, phone, postcode |
| TL Rural (three names) | LST-JDPYWNRY | LST-YYFAXKU4, LST-AHAF36RD | Same phone; kept row has email and office location |
| HCB Rural & Land Management | LST-RU7KUMCN | LST-843SFHMV | Same phone; kept row has the email |
| Prat Fencing | LST-ERHGSFHL | LST-UUASPXRF | Same phone and town |
| PTP Rural Fencing Contractor | LST-PFQQENF4 | LST-WHKB7M6P | Same name and phone (location flagged, below) |

None of the hidden rows has a farmer enquiry, a claim, a review or outreach
history. The one enquiry in these groups (ACM Platinum) is on the kept row.

## Hidden on instruction

- WNS Contracting: LST-QBGFK6SL and LST-UJH7DHJB, and both businesses.
  Limit: if WNS is imported again under a new Google place id, a new row would
  appear. Re-imports of these two source keys will not bring them back.

## Flag only (rows stay live; staff-only `listing_review_flags` table)

Only staff, admins and the service role can read the worklist. The SQL to read
it and mark a row done is in the header of `20261205100200_listing_review_flags.sql`.

**Not a fencing business, filed under Fencing contractor (21):** Rob Lee's
Temporary Barricades For Hire, Beehive Mountain Foods, Paul's Tyres & Farm
Maintenance, Leisure Pools Sapphire Coast, Tweed Coast Quality Decking,
W J Searl Bricklaying, Terry's Garden Care, Merimbula Landscaping, Eden
Landscaping, The Landscape Guye, Billingham Handyman Services, Chalms the
Handyman, Jim Kellett Handyman Service, Harrison's Handymen, Upkeep Home
Maintenance, Family Home Improvements, Fencing Warehouse Maitland and
Singleton Fence Supplies (suppliers, not contractors), Albury Temp Fence and
CCF Temp Fence (temporary fence hire), Barricade Fencing.

**Fencing, but pool/glass/aluminium, not farm fencing (11):** Coffs Coast Pool
Fencing, Independent Glass Pool Fencing, Pure Glass Pool Fencing, Castle Glass
Fencing, Scenic Glass Fencing, Instyle Glass, ClearView Railings, Quality
Handrails, Street Smart Aluminium Fencing and Screens, Topline Aluminium,
Albury Superior Screens.

**Location contradictions (5):**
- Terence Kelly Rural fencing and contracting (LST-GNW4YX9D): description says
  "based in Dubbo", postcode 2800 is Orange.
- WB Transport & Contracting (LST-A3PDEPD2): description says Nambucca Valley,
  postcode 2454 is Bellingen.
- PTP Rural Fencing Contractor (kept, LST-PFQQENF4): its duplicate said
  Taree–Wingham (2430) while both carried 2340 Tamworth.
- Benson Fencing (LST-JGF9KWG7 Lismore 2480, LST-9JAALSX8 Dubbo 2830): same
  phone, different towns. Not merged: check which town is right first.

**Same phone, different business names (7 rows):** Braithwaite Graham and
Speedline Fencing; Manwaring Ag Services and AgriBound; Frontier Rural and
Horizon Rural Services; Nagle Transport and SDM Refrigerated (freight). Could
be related companies or a data error.

**Wrong kind (1):** DNW Livestock Services (LST-HZ7L6TX6) is filed as a job ad
in a services category. It looks like a service offering. This is also the
row that made /jobs list 4 while its sidebar said 3 (fixed in code: each row
now counts on its kind's board).

Not flagged: two "North Coast Fencing" rows (Lismore, Kyogle) have different
phones and towns, so they are probably two businesses.

## Root cause found: wrong towns in descriptions

`public.regions.lga` is wrong for several postcodes (2800 → "Dubbo",
2830 → "Warrumbungle", 2340 → "Liverpool Plains", 2650 → "Narrandera",
2480 → "Ballina", 2850 → "Lithgow"). The description builder in the 18 Oct
migration falls back to `regions.lga` when a row has no suburb, which is how
Terence Kelly got "based in Dubbo". Only 2 live rows are affected today, but
every future import without a suburb will be. Not changed here: fixing the
regions data or the fallback is a separate change for Josh to approve.

## The guard (second draft)

An AFTER INSERT trigger on `listing_sources` refuses a new directory row whose
phone is already on a live contractor listing in the same category. Re-imports
of rows we already have are never blocked (they take the upsert's update
path). First-party posts are not blocked. Not checked: inactive source rows
(the adopt-staff-posts cron writes one to keep a staff post's contact private),
and a clash with a staff member's own active public-form post (the same cron
re-files those as directory rows). If a third live row has the phone, the
guard refuses the cron's ingest and the cron holds the staff post for a person.

Only 02/03/04/07/08 numbers count; 13 / 1300 / 1800 numbers are shared by
franchises. So the guard would **not** have caught the Sunset Fencing
duplicate above, which shares a 1300 number. Name-and-town checks and the
review worklist find those.

It does not lock: two people adding the same business in the same second could
both get through. Ali sees a clash in /dashboard/directory/add as
"duplicate_contractor_phone: ... LST-XXXXXXXX". The import preview
(`preview_scraped_import`) does not yet warn about it, and the bulk import
counts the row as failed without showing why.

After the dedupe, 4 live pairs still share a phone in the same category. All 4
are on the review worklist; the guard leaves existing rows alone.
