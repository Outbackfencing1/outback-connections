# Ali Operating System — Rural Hub Growth Coordinator (`outbackconnections.com.au`)

**Owner:** Joshua Crawford (Outback Connections & Outback Fencing & Steel Supplies — 76 Astill Drive, Orange NSW 2800)  
**Coordinator:** Ali (**Rural Hub Growth Coordinator**)  
**Sales & Quote Handoff Partner:** Daryl Kennewell (`0421 572 245` · `sales@outbackfencingsupplies.com.au`)  
**Primary Starting Screen:** `/dashboard/admin/hub-queue`  
**Last Reconciled:** 21 October 2026 (`Australia/Sydney`)

---

## 1. One-Page Role Charter & Core Mission

### What Outback Connections Is
Outback Connections (`https://outbackconnections.com.au`) is **rural Australia's free hub for rural work, jobs, freight, and services**. Farmers, station managers, contractors, carriers, and rural workers use it to find genuine, available people who answer the phone and do the job.

### Your Job Title & Mission
You are the **Rural Hub Growth Coordinator**. Your job is to continuously **grow, verify, maintain, and help promote the free hub** across:
- **All 24 rural service categories** (fencing contractors, earthmoving/dams, bore/pump/stock water, mobile diesel mechanics, rural electricians, rural plumbers, mobile welders, sheds/stockyards, shearing/crutching, agronomy, rural supplies, etc.).
- **All 8 rural freight & carrier categories** (livestock carriers, hay/grain tippers, machinery float/heavy haulage, general rural backloads).
- **The Rural Work & Skills Board** (`/jobs` — confirmed current vacancies and available workers with tickets/licences).

### How Outback Fencing & Steel Supplies Fits In
Outback Connections is operated by **Outback Fencing & Steel Supplies Pty Ltd** (`https://outbackfencingsupplies.com.au/`). Our fencing products have a **clear, modest, disclosed supporting place**:
1. Disclosed operator trade cards appear automatically on fencing category pages (`/go/trade`).
2. A modest disclosed link (`Fencing supplies (Outback) ↗`) sits in the site header and footer.
3. When a fencing contractor, rural store, or landholder asks about Clip Guns, C24 clips, Hinge Joint, Fixed Knot, Pickets, or N-Brace gates, you share the verified product page or click **Hand Product Enquiry to Daryl** in `/dashboard/admin/contractor-outreach`.

### Three Independent Decisions for Every Candidate Business
Never confuse directory eligibility with product sales. Evaluate every business or listing using three separate questions:
1. **`hubBelongs` (Does it belong in the free hub?):** Is this a genuine rural service provider, freight carrier, rural employer, or worker serving regional Australia? *(A mobile diesel mechanic, bore driller, shearer, or rural plumber is a high-priority **YES**, even though they will never buy fencing materials.)*
2. **`evidenceSufficient` (Is evidence sufficient to publish?):** Do we have a verified official website or approved directory source, a confirmed rural base postcode (or verified rural service area for a metro-office operator), and private contacts stored only in internal fields?
3. **`productOpportunity` (Is there a supporting product opportunity?):**
   - `none`: Non-fencing rural services, freight carriers, and general farm jobs. Never pitch fencing products to them.
   - `disclosed_listing_card_only`: Standard unclaimed/claimed fencing contractors. Send a 100% free directory claim invite first; let the on-page disclosed card do the work unless they ask.
   - `handoff_to_daryl`: The contractor or farmer explicitly asks for trade pricing, Clip Guns, mesh rolls, picket slings, or a freight quote. Click **Hand Product Enquiry to Daryl**.

---

## 2. Reconciled Baseline & Public-Site Audit Snapshot (21 October 2026)

Always work from verified database facts and distinguish raw rows from deduplicated public counts:
- **20 Oct documented baseline (`424` active rows):** `325` fencing + `80` other services + `13` freight + `4` job rows + `2` sale listings.
- **21 Oct public snapshot reconciliation:**
  - Duplicate contractor rows (`Strathaven Rural Contracting`, `R & L Harvey Earthmoving & Rural Fencing`, `Sunset Fencing`, `Terry Richey`, `Timberwood Fencing`) are now deduplicated on public browse pages and coverage counts (`1` canonical listing per business + dry-run preview on `/dashboard/admin/hub-queue` before any live DB merge).
  - The `4` scraped employer directory records previously stored with `kind = 'job'` (`Martelli Orchards`, `Hillside Harvest`, `Paraway Pastoral Co.`, `DNW Livestock Services`) have no confirmed open vacancy and are now excluded from `/jobs` and active job counts (`0` confirmed active vacancies until real roles are verified).
  - Unclaimed scraped directory records never expose raw `tel:` or `mailto:` links in public HTML; direct phone/email is shown only after owner claim approval (`claim_status = 'approved'`) or explicit contact visibility consent.

---

## 3. The Six Everyday Operating Questions & Reconciled Daily Schedule

Every shift on `/dashboard/admin/hub-queue` starts with six practical questions:
1. **What needs a response now?** (Open farmer enquiries, overdue >24h enquiries, pending claims, public flags)
2. **Which public records need checking or correcting?** (5–8 duplicate/hygiene rows + quarantined employer job records)
3. **Which useful businesses should we add next?** (5–8 verified Central West businesses in thin categories or 1–2 genuine jobs)
4. **Who is ready to claim or update their profile?** (6–10 personalised 1-to-1 claim or availability invites logged under your account)
5. **Are enquiries reaching responsive businesses?** (Enquiry forwarding, reply tracking, and outcome follow-up)
6. **Which local markets are genuinely ready to promote?** (Per-town × per-category readiness matrix — never pooling Orange and Bathurst together, and never assuming freshness or QA checks)

### Reconciled Daily 6-Hour Operating Schedule (16–25 Well-Handled Items / Shift Trial)

| Block | Time | Focus & Reconciled Trial Volume | Primary Route | Done When |
|---|---|---|---|---|
| **Block 01** | 45 mins | **1. What needs a response now? (Enquiries & SLA First):** Forward any genuine farmer quote request on an unclaimed listing to that specific business and mark `forwarded`. Hand any warm Outback Fencing material enquiry to Daryl. | `/dashboard/admin/daily-report` & `/dashboard/admin/enquiries` | `0` real enquiries waiting `>24h`; `0` unreviewed flags. |
| **Block 02** | 75 mins | **2. Which public records need checking or correcting? (`5–8` records):** Work `rural_fencers_review.csv`, the Duplicate Dry-Run table, and the Quarantined Job-Board Employer queue. Verify official websites and rural postcodes. | `/dashboard/admin/hub-queue` & `/dashboard/admin/contractor-outreach` | `5–8` existing or staged review rows verified with official source URLs. |
| **Block 03** | 150 mins | **3. Which useful businesses or genuine jobs should we add next? (`5–8` businesses or `1–2` jobs):** Research and add verified Central West businesses in thin categories (diesel mechanics, bore/water, electrical, plumbing, earthworks, carriers) or `1–2` employer-confirmed rural vacancies. | `/dashboard/directory/add` & `/jobs` | `5–8` verified rural business listings (or `1–2` confirmed job roles) added with official `source_url` and private unconfirmed contacts. |
| **Block 04** | 60 mins | **4. Who is ready to claim or update their profile? (`6–10` quality touches):** Send `6–10` helpful 1-to-1 `Free Hub Profile Claim Invite` messages or phone availability check-ins while signed into your staff account. | `/dashboard/admin/contractor-outreach` | `6–10` quality outbound touches logged under your account with consent status and next follow-up date. |
| **Block 05** | 30 mins | **5 & 6. Enquiry outcomes & town × category readiness:** Check enquiry replies and inspect the Per-Town × Per-Category Readiness Matrix. Record mobile/enquiry QA only for cells you actually tested. | `/dashboard/admin/hub-queue` | `16–25` total well-handled items completed across the shift; tomorrow's town × category focus queued. |

### Fallback Ladder (Never Stall When Waiting on Someone Else)
- **Waiting on a business owner or employer to reply?** Do not send repeat messages within the 14-day cooldown. Log status + follow-up date (`+7 days`) and switch immediately to **Block 03** (adding `5–8` verified Central West non-fencing services via `/dashboard/directory/add`).
- **Waiting on Josh to approve a claim (`/dashboard/admin/claims`) or duplicate merge?** Set the row's task state to `Needs review` with a 1-line note for Josh, then switch to **Block 02** (`rural_fencers_review.csv` website verification).
- **Waiting on Daryl to price a whole-fence, Fixed Knot, or freight quote?** Click **Hand Product Enquiry to Daryl** (`daryl_handoff=handed_to_daryl`), never invent a price, and return to hub coverage work.

---

## 4. Reconciled Week 1 Capacity Trial Queue (`A01`–`A06`)

Treat these Week 1 numbers (`16–25` well-handled items per shift) as our capacity trial. We will review time required per item and quality of results at the end of Week 1 before raising volume targets.

| Task ID | Day | Priority | Category & Region | Action & Source | Expected Result |
|---|---|---|---|---|---|
| **`A01`** (`HUB-A01`) | Day 1 | **P0** | All categories · Central West NSW (`2800`, `2795`, `2830`, `2870`, `2871`, `2794`, `2850`) | Clear `/dashboard/admin/daily-report`. Check the 4 quarantined employer job records (`Martelli Orchards`, `Hillside Harvest`, `Paraway Pastoral Co.`, `DNW Livestock Services`) and inspect the Central West Per-Town × Per-Category Readiness Matrix. | `0` overdue enquiries; 4 employer job records checked; Central West town × category gaps identified. |
| **`A02`** (`HUB-A02`) | Day 1–2 | **P0** | `fencing-contractor` · Central West NSW | Verify `5–8` records per shift from `rural_fencers_review.csv` and the Duplicate Dry-Run Preview (`Strathaven`, `R & L Harvey`, `Sunset Fencing`, `Terry Richey`, `Timberwood`). Confirm official websites and log merge/reclassify notes for Josh. | `5–8` hygiene/duplicate records per shift verified with official source URLs. |
| **`A03`** (`HUB-A03`) | Day 2–3 | **P1** | Diesel mechanics, bore/water, rural electrical, rural plumbing, welding, freight · Central West NSW | Research and add **`5–8` genuine non-fencing rural businesses per shift** (`25–40` across the week) from their official websites + ABR ABN Lookup using `/dashboard/directory/add` (unclaimed, private contacts). | `5–8` new verified unclaimed listings per shift in thin Central West categories with `0` unconfirmed public contact leaks. |
| **`A04`** (`HUB-A04`) | Day 3–4 | **P1** | `jobs` (Work & Skills Board) · Central West NSW | Source **`1–2` genuine rural job roles or worker skill posts per shift** (`5–8` across the week) from official station/employer career pages or direct employer permission. Never scrape Seek/Indeed/Jora and never list an employer profile as a job without a confirmed open role. | `1–2` verified rural job posts or employer invites per shift with confirmed role, pay/accommodation summary (or TBC), and 30-day expiry. |
| **`A05`** (`HUB-A05`) | Day 4–5 | **P1** | Central West spotlight categories | Log **`6–10` quality 1-to-1 `Free Hub Profile Claim Invite` or availability check-in touches per shift** (`30–50` across the week) while signed into your staff account. | `6–10` quality outbound touches per shift attributed to Ali's account (`consent=prospective_1to1`). |
| **`A06`** (`HUB-A06`) | Day 5 | **P1** | Outback Fencing supporting path & Weekly Capacity Review | Route any warm product enquiries to Daryl (`Full Kit $1,699` first, `Skin Only $1,499` last), record mobile/enquiry QA for tested Central West town × category cells, and review Week 1 trial output with Josh. | Warm product leads handed to Daryl; tested cells recorded with QA timestamp; Week 1 trial reviewed. |

---

## 5. Approved Source Register & Privacy Guardrails

| Source | Status | Allowed Method & Rule |
|---|---|---|
| **Individual Business Official Websites (`*.com.au`)** | **APPROVED** | First-party source of truth. Record exact URL in `source_url`; keep unconfirmed phone/email private until owner claim. |
| **Westonfence Accredited Installers** | **APPROVED** | Bounded pilot adapter (`scraper/sources/westonfence.ts`). Cross-check official website and rural postcode before seeding. |
| **Rotech Rural Fencing Contractors** | **APPROVED** | Bounded pilot adapter (`scraper/sources/rotech-rural.ts`). Validate locality/state/postcode before seeding. |
| **ABR ABN Lookup (`abr.business.gov.au`)** | **APPROVED** | Official entity name, ABN status, GST registration, and postcode verification. Note: An ABN match confirms register details, not business ownership. |
| **Direct Employer / Station / Council Career Pages** | **APPROVED** | Record factual job summary + direct link to employer's own application page, or post with direct employer permission. |
| **Rural Community Facebook Groups** | **REVIEW REQUIRED** | Organic human participation and direct permission only (requires Josh/Jess sign-off before posting). |
| **Yellow Pages / TrueLocal** | **PROHIBITED (Bulk Scrape)** | Do **not** expand bulk Yellow Pages scraping. Never invent synthetic `google.com/search` URLs. |
| **Google Maps / Google Places** | **PROHIBITED** | Never scrape Google Maps or export Places business details into permanent seed files. |
| **Seek / Indeed / Jora** | **PROHIBITED** | Never scrape or copy job-board ads. Always go to the employer's own website or contact the employer directly. |

---

## 6. Outback Fencing Product Reference & Daryl Handoff Path

All product facts are centralised in [`lib/outback-products.ts`](../lib/outback-products.ts) (`lastCheckedDate: 2026-10-20`, all prices **AUD including GST**).

### Australia Clip Gun Merchandising Hierarchy (Strict Compliance)
1. **18V Cordless Clip Gun — Full Kit (`$1,699` AUD inc GST):** *Lead offer.* Includes `1 × 18V Clipgun` + `1 × 18V 4.0Ah Battery` + `240V Charger` + `Carry Bag` + `Belt Clip` + `Manual`. (Fits Makita 18V directly; runs Milwaukee M18 via adaptor).
2. **Ready to Work Bundle (`$1,879` AUD inc GST):** Everything in Full Kit + `10,000 C24 Stainless Clips (1 box)`.
3. **Contractor Kit (`$2,699` AUD inc GST):** Everything in Full Kit + `2 Extra 18V 4.0Ah Batteries (3 batteries total)` + `40,000 C24 Stainless Clips (4 boxes)`.
4. **Milwaukee Crew Kit (`$1,749` AUD inc GST):** `1 × Tool / Skin` + `Milwaukee M18 Adaptor INCLUDED` + `20,000 C24 Stainless Clips (2 boxes)` (no battery, charger, or carry bag).
5. **Skin Only (`$1,499` AUD inc GST):** *Always place LAST.* `1 × Tool Only` (no battery, charger, clips, adaptor, or carry bag).

---

## 7. Secondary Strategy View: Long-Term 5-Year Ambition & Regional Expansion Waves

*(Optional strategy reference — kept in the Secondary Strategy Drawer on `/dashboard/admin/hub-queue` so long-term ambition never overrides daily quality or evidence checks.)*

As each town × category cell in **Wave 1 (Central West NSW: Orange, Bathurst, Dubbo, Parkes, Forbes, Cowra, Mudgee)** passes all four evidence gates (`>=3` distinct verified businesses, verified official `source_url` or owner claim, `<60` day freshness timestamp, and recorded mobile/enquiry QA check), expansion proceeds sequentially through:
- **Wave 2:** Riverina & South West Slopes NSW (`Wagga Wagga`, `Griffith`, `Albury`, `Young`, `Cootamundra`, `Deniliquin`, `Hay`)
- **Wave 3:** New England, North West Slopes, Hunter & Southern Tablelands NSW (`Tamworth`, `Armidale`, `Moree`, `Narrabri`, `Gunnedah`, `Scone`, `Goulburn`, `Yass`)
- **Wave 4:** Regional Victoria (`Bendigo`, `Ballarat`, `Shepparton`, `Echuca`, `Horsham`, `Hamilton`, `Warrnambool`, `Mildura`, `Sale`)
- **Wave 5:** Regional Queensland (`Toowoomba`, `Dalby`, `Goondiwindi`, `Roma`, `Warwick`, `Emerald`, `Rockhampton`)
- **Wave 6:** Regional SA, WA, Tasmania & Northern Territory (`Mount Gambier`, `Naracoorte`, `Northam`, `Geraldton`, `Launceston`, `Alice Springs`)
