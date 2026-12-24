import Link from "next/link";
import { createAnonClient } from "@/lib/supabase/anon";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { filterRuralRecords } from "@/lib/rural-postcodes";
import {
  WORKER_TICKETS,
  WORKER_TICKET_LABELS,
  isEligiblePublishedJobListing,
} from "@/lib/work-board";
import { COMMODITY_GROUPS } from "@/lib/sale";

export const QUICK_TICKETS: { code: string; label: string }[] = [
  { code: "mc_licence", label: "MC Truck Drivers" },
  { code: "hc_licence", label: "HC / HR Drivers" },
  { code: "header_operator", label: "Header & Harvester Operators" },
  { code: "tractor_gps", label: "Tractor & GPS Operators" },
  { code: "excavator_dozer", label: "Excavator & Dozer" },
  { code: "fencing", label: "Rural Fencers" },
  { code: "shearing_crutching", label: "Shearers & Crutchers" },
  { code: "livestock_dogs", label: "Station Hands & Dogs" },
  { code: "welding_mechanic", label: "Diesel Mechanics & Welders" },
  { code: "chemcert_spraying", label: "ChemCert Spraying" },
];

// Canonical underscored sub_category codes matching lib/sale.ts COMMODITY_GROUPS.
export const QUICK_COMMODITIES: { code: string; label: string; categorySlug: string }[] = [
  { code: "cattle_steers", label: "Cattle (Steers & Feeders)", categorySlug: "livestock" },
  { code: "cattle_cows_calves", label: "Cows & Calves", categorySlug: "livestock" },
  { code: "sheep_lambs", label: "Sheep & Lambs", categorySlug: "livestock" },
  { code: "lucerne_hay", label: "Lucerne Hay", categorySlug: "hay-fodder" },
  { code: "wheaten_hay", label: "Wheaten Hay", categorySlug: "hay-fodder" },
  { code: "silage", label: "Silage", categorySlug: "hay-fodder" },
  { code: "barley", label: "Feed Barley", categorySlug: "grain-feed" },
  { code: "wheat", label: "Wheat", categorySlug: "grain-feed" },
  { code: "tractor", label: "Tractors", categorySlug: "machinery" },
  { code: "header_harvester", label: "Headers & Harvesters", categorySlug: "machinery" },
  { code: "hinge_joint_mesh", label: "Mesh, Pickets & Gates", categorySlug: "fencing-materials" },
];

export default async function RuralMarketplaceHub() {
  const sb = createAnonClient();
  const nowIso = new Date().toISOString();

  const [jobsRes, salesRes] = await Promise.all([
    fetchAllRows((first, last) =>
sb
      .from("listings")
      .select(
        `
        id, slug, kind, title, description, postcode, state, user_id, data_source, source_platform, source_url, metadata,
        category:categories(slug, label, pillar),
        business:businesses(claim_status, website_url),
        job_details(direction, work_type, pay_type, pay_amount, start_date, duration_text, accommodation_provided, tickets, travel_willingness, experience_years)
      `
      )
      .eq("kind", "job")
      .eq("status", "active")
      .is("canonical_listing_id", null)
      .gt("expires_at", nowIso)
    .order("id")
    .range(first, last)
  ),
    fetchAllRows((first, last) =>
sb
      .from("listings")
      .select(
        `
        id, postcode, state,
        category:categories(slug),
        sale_details(sub_category)
      `
      )
      .eq("kind", "for_sale")
      .eq("status", "active")
      .is("canonical_listing_id", null)
      .gt("expires_at", nowIso)
    .order("id")
    .range(first, last)
  ),
  ]);

  const eligibleJobs = filterRuralRecords(jobsRes.data ?? []).filter((r) =>
    isEligiblePublishedJobListing(r)
  );
  const ticketCounts = new Map<string, number>();
  for (const j of eligibleJobs) {
    const jd = Array.isArray(j.job_details) ? j.job_details[0] : j.job_details;
    const tks = Array.isArray(jd?.tickets) ? (jd.tickets as string[]) : [];
    for (const t of tks) {
      ticketCounts.set(t, (ticketCounts.get(t) ?? 0) + 1);
    }
  }
  const activeQuickTickets = QUICK_TICKETS.filter((t) => (ticketCounts.get(t.code) ?? 0) > 0);

  const ruralSales = filterRuralRecords(salesRes.data ?? []);
  const subCatCounts = new Map<string, number>();
  const parentCatCounts = new Map<string, number>();
  for (const s of ruralSales) {
    const sd = Array.isArray(s.sale_details) ? s.sale_details[0] : s.sale_details;
    const cat = Array.isArray(s.category) ? s.category[0] : s.category;
    if (sd?.sub_category) {
      subCatCounts.set(sd.sub_category, (subCatCounts.get(sd.sub_category) ?? 0) + 1);
    }
    if (cat?.slug) {
      parentCatCounts.set(cat.slug, (parentCatCounts.get(cat.slug) ?? 0) + 1);
    }
  }
  const activeQuickCommodities = QUICK_COMMODITIES.filter((c) => {
    if ((subCatCounts.get(c.code) ?? 0) > 0) return true;
    if (c.code === "hinge_joint_mesh" && (parentCatCounts.get("fencing-materials") ?? 0) > 0) {
      return true;
    }
    return false;
  });

  return (
    <section
      aria-label="Rural marketplace search and quick actions"
      className="mx-auto max-w-6xl px-4 pb-8 sm:px-6 lg:px-8"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Door 1: Two-Sided Rural Work & Skills Board */}
        <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-900">
              Work &amp; Skills Board · Free
            </span>
            <Link
              href="/jobs"
              className="text-xs font-semibold text-green-800 underline hover:text-green-950"
            >
              Open work board →
            </Link>
          </div>

          <h2 className="mt-3 text-xl font-bold text-neutral-900 sm:text-2xl">
            Rural workers, drivers &amp; machine operators
          </h2>
          <p className="mt-1 text-sm text-neutral-700">
            Search truck drivers, header &amp; machine operators, fencers, shearers and station
            hands by licence/ticket and town — or put your own skills and rates on the board.
          </p>

          <form action="/jobs" method="get" className="mt-4 grid gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Looking for</span>
              <select
                name="direction"
                defaultValue=""
                className="mt-1 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Workers &amp; jobs hiring</option>
                <option value="available_for_work">Workers &amp; operators available</option>
                <option value="hiring">Farms &amp; businesses hiring</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Licence / skill</span>
              <select
                name="ticket"
                defaultValue=""
                className="mt-1 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Any ticket or skill</option>
                {WORKER_TICKETS.map((t) => (
                  <option key={t} value={t}>
                    {WORKER_TICKET_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Town or postcode</span>
              <div className="mt-1 flex gap-2">
                <input
                  name="postcode"
                  type="text"
                  maxLength={40}
                  placeholder="Orange or 2800"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
                >
                  Search
                </button>
              </div>
            </label>
          </form>

          {activeQuickTickets.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Active skills &amp; tickets:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeQuickTickets.map((t) => (
                  <Link
                    key={t.code}
                    href={`/jobs?ticket=${t.code}`}
                    className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:border-green-700 hover:bg-green-50 hover:text-green-900"
                  >
                    {t.label} ({ticketCounts.get(t.code)})
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            // Say the board is empty only when it is. Live ads may just list other tickets.
            !jobsRes.error &&
            eligibleJobs.length === 0 && (
              <p className="mt-4 rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600">
                New regional board — no live job ads this week. Put your tickets &amp; availability
                up free, or post a role so local operators find you first.
              </p>
            )
          )}

          <div className="mt-auto pt-5">
            <div className="flex flex-wrap items-center gap-2.5 border-t border-neutral-100 pt-4">
              <Link
                href="/post/job?direction=available_for_work"
                className="inline-flex items-center justify-center rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
              >
                + List your skills &amp; tickets
              </Link>
              <Link
                href="/post/job?direction=hiring"
                className="inline-flex items-center justify-center rounded-xl border border-green-700 bg-white px-4 py-2.5 text-sm font-semibold text-green-800 hover:bg-green-50"
              >
                + Post a job (Hiring)
              </Link>
            </div>
          </div>
        </div>

        {/* Door 2: Livestock, Harvest & Gear Marketplace */}
        <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950">
              Livestock, Harvest &amp; Gear · 0% Commission
            </span>
            <Link
              href="/sale"
              className="text-xs font-semibold text-green-800 underline hover:text-green-950"
            >
              Open marketplace →
            </Link>
          </div>

          <h2 className="mt-3 text-xl font-bold text-neutral-900 sm:text-2xl">
            Buy &amp; sell livestock, hay, grain and gear
          </h2>
          <p className="mt-1 text-sm text-neutral-700">
            Cattle, sheep, lucerne &amp; cereal hay, feed grain, headers, tractors and fencing
            steel. Deal direct with the property — zero commission or agent fees.
          </p>

          <form action="/sale" method="get" className="mt-4 grid gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Side</span>
              <select
                name="side"
                defaultValue=""
                className="mt-1 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">For sale &amp; wanted</option>
                <option value="supply">For sale (Available)</option>
                <option value="demand">Wanted to buy (Chasing)</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Stock, crop or gear</span>
              <select
                name="sub_category"
                defaultValue=""
                className="mt-1 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">All stock, crops &amp; gear</option>
                {COMMODITY_GROUPS.map((g) => (
                  <optgroup key={g.categorySlug} label={g.groupLabel}>
                    {g.options.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-neutral-700">Town or postcode</span>
              <div className="mt-1 flex gap-2">
                <input
                  name="postcode"
                  type="text"
                  maxLength={40}
                  placeholder="Orange or 2800"
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
                >
                  Search
                </button>
              </div>
            </label>
          </form>

          <div className="mt-4">
            {activeQuickCommodities.length > 0 ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Currently listed for sale:
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {activeQuickCommodities.map((c) => (
                    <Link
                      key={c.code}
                      href={`/sale?sub_category=${c.code}`}
                      className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:border-green-700 hover:bg-green-50 hover:text-green-900"
                    >
                      {c.label}
                    </Link>
                  ))}
                  <span className="text-xs text-neutral-500">
                    · Have cattle, hay or machinery to move? Post free below.
                  </span>
                </div>
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600">
                Growing regional marketplace — list paddock stock, hay, grain or gear free with
                zero commission.
              </p>
            )}
          </div>

          <div className="mt-auto pt-5">
            <div className="flex flex-wrap items-center gap-2.5 border-t border-neutral-100 pt-4">
              <Link
                href="/post/sale?side=supply"
                className="inline-flex items-center justify-center rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-green-800"
              >
                + Sell stock, hay or gear
              </Link>
              <Link
                href="/post/sale?side=demand"
                className="inline-flex items-center justify-center rounded-xl border border-green-700 bg-white px-4 py-2.5 text-sm font-semibold text-green-800 hover:bg-green-50"
              >
                + Post wanted to buy
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Trust, Verification & Community Reviews Banner */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-green-200 bg-green-50/70 px-5 py-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-green-700 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              Know who you&apos;re dealing with
            </span>
            <span className="text-xs font-semibold text-green-950">
              ABN checks · Self-declared insurance · Community reviews
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-700 sm:text-sm">
            Look someone up before you load a truck or hire crew. Each profile says whether the owner has claimed it and what has been checked. You can add your ABN and insurance to your own profile.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/profiles"
            className="rounded-xl bg-green-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-green-800 sm:text-sm"
          >
            Browse people &amp; vendors →
          </Link>
          <Link
            href="/dashboard/settings"
            className="rounded-xl border border-green-700 bg-white px-3.5 py-2 text-xs font-semibold text-green-800 hover:bg-green-50 sm:text-sm"
          >
            Set up your profile
          </Link>
        </div>
      </div>
    </section>
  );
}
