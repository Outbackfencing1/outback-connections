import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isGuideSponsorshipEnabled,
  summarizeSponsorLedger,
  sydneyDateIso,
  type SponsorCampaign,
  type SponsorCampaignEvent,
} from "@/lib/sponsorships";
import SponsorDeskClient from "./SponsorDeskClient";

export const metadata = {
  title: "Regional Guide Sponsorships — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminSponsorshipsPage() {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/signin?next=/dashboard/admin/sponsorships");

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  const isAdmin = Boolean(profile?.is_admin);
  const isStaff = isAdmin || Boolean(profile?.is_staff);
  if (!isStaff) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Guide Sponsorships</h1>
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Staff and admins only</p>
        </div>
      </div>
    );
  }

  const featureEnabled = isGuideSponsorshipEnabled();
  const todaySydney = sydneyDateIso();

  let campaigns: SponsorCampaign[] = [];
  let events: SponsorCampaignEvent[] = [];
  let migrationNotice: string | null = null;

  const admin = createAdminClient();
  if (admin) {
    const { data: cRows, error: cErr } = await admin
      .from("sponsor_campaigns")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (cErr) {
      migrationNotice =
        cErr.code === "42P01" || cErr.message.includes("sponsor_campaigns")
          ? "Sponsorship database tables are staged locally in supabase/migrations/20261122121000_regional_guide_sponsorships.sql and have not been applied to this database yet."
          : cErr.message;
    } else {
      campaigns = (cRows ?? []) as SponsorCampaign[];
      const { data: evRows } = await admin
        .from("sponsor_campaign_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      events = (evRows ?? []) as SponsorCampaignEvent[];
    }
  } else {
    migrationNotice = "Service role key is not configured on this environment.";
  }

  const ledger = summarizeSponsorLedger(campaigns, todaySydney);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Regional Guide Sponsorships</h1>
          <p className="mt-1 text-sm text-neutral-700">
            Private sponsor desk and delivery ledger. Directory results, quotes, reviews, and badges
            never depend on advertising.
          </p>
        </div>
        <Link href="/guides/orange-fencing" className="text-sm font-medium underline">
          Preview public Orange guide →
        </Link>
      </div>

      {/* Release gate banner */}
      <div
        className={`mt-5 rounded-xl border p-4 text-xs ${
          featureEnabled
            ? "border-green-300 bg-green-50 text-green-950"
            : "border-amber-300 bg-amber-50 text-amber-950"
        }`}
      >
        <p className="font-bold">
          Public display gate (`ENABLE_GUIDE_SPONSORSHIPS`):{" "}
          {featureEnabled ? "ON — approved live campaigns can render" : "OFF (Safe Default)"}
        </p>
        <p className="mt-1">
          {featureEnabled
            ? "Only owner-approved campaigns within their booked Sydney dates render on the matching guide."
            : "Public guides show zero advertisements while this flag is off. Set ENABLE_GUIDE_SPONSORSHIPS=true only after FAQ/About checks and owner sign-off."}
        </p>
      </div>

      {migrationNotice && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <p className="font-bold">Migration status</p>
          <p className="mt-1">{migrationNotice}</p>
        </div>
      )}

      {/* Ledger separation: Independent vendors vs House promotions */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-green-800">
            Independent Vendors (Ex GST)
          </p>
          <p className="mt-2 text-2xl font-bold text-neutral-900">
            A${(ledger.independent.cashCollectedExGstCents / 100).toFixed(2)}{" "}
            <span className="text-xs font-normal text-neutral-600">collected</span>
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            {ledger.independent.totalCampaigns} bookings · {ledger.independent.liveNow} live ·{" "}
            {ledger.independent.deliveredPlacements} delivered · {ledger.independent.renewalsPaid}{" "}
            renewed · A${(ledger.independent.quotedExGstCents / 100).toFixed(2)} quoted
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
            House Promotions (Outback Fencing — Tracked Separately)
          </p>
          <p className="mt-2 text-2xl font-bold text-neutral-900">
            {ledger.house.totalCampaigns} campaigns{" "}
            <span className="text-xs font-normal text-neutral-600">
              ({ledger.house.liveNow} live)
            </span>
          </p>
          <p className="mt-1 text-xs text-neutral-600">
            Kept separate from independent cash collected and vendor renewal counts.
          </p>
        </div>
      </div>

      <div className="mt-8">
        <SponsorDeskClient
          campaigns={campaigns}
          events={events}
          isAdmin={isAdmin}
          todaySydney={todaySydney}
        />
      </div>
    </div>
  );
}
