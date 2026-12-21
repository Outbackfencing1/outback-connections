// /dashboard/fencers — staff only. Who to ring next, closest to Orange first,
// with the private number we found. Tap a name to fill in what they say.
import Link from "next/link";
import { redirect } from "next/navigation";
import { displayPhone } from "@/lib/fencer-confirm";
import { isMissingTable } from "@/lib/fencer-store";
import { FENCING_CATEGORY, plainDate } from "@/lib/fencers";
import { distanceLabel, HOME_POSTCODE, HOME_TOWN, roadKm, townFor } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import { contactFromRawPayloads } from "@/lib/private-contact";
import { filterRuralRecords } from "@/lib/rural-postcodes";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhoneHref } from "@/lib/trust";
import { NotAllowed, PracticeBar } from "./StaffGate";

export const metadata = {
  title: "Ring fencers — Outback Connections",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const PAGE_SIZE = 30;

type Entry = {
  id: string;
  title: string;
  postcode: string;
  suburb: string | null;
  km: number | null;
  phone: string | null;
  confirmed_on: string | null;
  texts: "yes" | "stopped" | null;
  dontRing: boolean;
};

function sampleEntries(): Entry[] {
  return SAMPLE_FENCERS.map((f, i) => ({
    id: f.listing_id,
    title: f.title,
    postcode: f.postcode,
    suburb: f.suburb,
    km: roadKm(HOME_POSTCODE, f.postcode),
    phone: f.public_phone ?? "0491 570 158",
    confirmed_on: i < 2 ? f.confirmed_on : null,
    texts: i < 2 ? "yes" : null,
    dontRing: false,
  }));
}

export default async function FencersToRingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const q = get("q").slice(0, 60);
  const show = get("show") === "confirmed" ? "confirmed" : "todo";
  const page = Math.max(1, parseInt(get("page") || "1", 10) || 1);
  const practice = isPracticeMode();

  let entries: Entry[];
  let notReady = false;
  if (practice) {
    entries = sampleEntries();
  } else {
    const access = await getStaffAccess();
    if (!access.ok && access.reason === "not_signed_in") redirect("/signin?next=/dashboard/fencers");
    if (!access.ok) return <NotAllowed message={access.message} />;
    const admin = createAdminClient();
    if (!admin) return <NotAllowed message="This screen isn't set up on this copy of the site." />;

    const [{ data: rows, error }, confirmed, priv, outreach] = await Promise.all([
      admin
        .from("listings")
        .select("id, title, postcode, business_id, business:businesses(suburb), category:categories!inner(slug)")
        .eq("kind", "service_offering")
        .eq("categories.slug", FENCING_CATEGORY)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString())
        .limit(1000),
      admin.from("confirmed_fencers").select("listing_id, confirmed_on").limit(1000),
      admin.from("fencer_private").select("listing_id, text_consent_at, text_stopped_at").limit(1000),
      admin.from("business_outreach").select("business_id").eq("outreach_status", "do_not_contact").limit(1000),
    ]);
    // Fail closed: without the do-not-contact list we can't say who is safe to ring.
    if (error || outreach.error) {
      console.error("[fencers] list failed:", error?.message ?? outreach.error?.message);
      return <NotAllowed message="Couldn't load the list just now. Try again in a minute." />;
    }
    notReady = isMissingTable(confirmed.error) || isMissingTable(priv.error);
    const when = new Map((confirmed.data ?? []).map((c) => [c.listing_id as string, c.confirmed_on as string]));
    const texts = new Map(
      (priv.data ?? []).map((p) => [p.listing_id as string, p.text_stopped_at ? "stopped" : p.text_consent_at ? "yes" : null] as const)
    );
    const dont = new Set((outreach.data ?? []).map((o) => o.business_id as string));
    entries = filterRuralRecords(rows ?? []).map((r) => {
      const biz = Array.isArray(r.business) ? r.business[0] : r.business;
      return {
        id: r.id,
        title: r.title,
        postcode: r.postcode,
        suburb: biz?.suburb ?? null,
        km: roadKm(HOME_POSTCODE, r.postcode),
        phone: null,
        confirmed_on: when.get(r.id) ?? null,
        texts: texts.get(r.id) ?? null,
        dontRing: !!r.business_id && dont.has(r.business_id),
      };
    });
  }

  const confirmedCount = entries.filter((e) => e.confirmed_on).length;
  const todoCount = entries.length - confirmedCount;
  const needle = q.toLowerCase();
  const matching = entries
    .filter((e) => (show === "confirmed" ? e.confirmed_on : !e.confirmed_on) )
    .filter((e) => !needle || `${e.title} ${e.suburb ?? ""} ${e.postcode} ${townFor(e.postcode) ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (a.km ?? 9999) - (b.km ?? 9999) || a.title.localeCompare(b.title, "en-AU"));
  const shown = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Private numbers are fetched only for the rows on screen.
  if (!practice && shown.length > 0) {
    const admin = createAdminClient();
    const { data: sources } = admin
      ? await admin.from("listing_sources").select("listing_id, raw_payload").in("listing_id", shown.map((e) => e.id))
      : { data: null };
    const byId = new Map<string, unknown[]>();
    for (const s of sources ?? []) byId.set(s.listing_id, [...(byId.get(s.listing_id) ?? []), s.raw_payload]);
    for (const e of shown) {
      const raw = contactFromRawPayloads(byId.get(e.id) ?? []).phone;
      e.phone = displayPhone(raw) ?? raw;
    }
  }

  const link = (over: Record<string, string>) => {
    const p = new URLSearchParams({ ...(show === "confirmed" ? { show } : {}), ...(q ? { q } : {}), ...over });
    const s = p.toString();
    return s ? `/dashboard/fencers?${s}` : "/dashboard/fencers";
  };
  const tab = (on: boolean) =>
    `flex min-h-12 flex-1 items-center justify-center rounded-lg px-3 text-base font-semibold ${on ? "bg-green-700 text-white" : "bg-neutral-100 text-neutral-800"}`;
  const saved = get("saved").slice(0, 120);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Ring fencers</h1>
        <Link href="/dashboard" className="text-sm underline">
          ← Dashboard
        </Link>
      </div>
      {practice && <PracticeBar>Draft: made-up fencers. Nothing here is saved.</PracticeBar>}
      {notReady && (
        <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-base text-amber-950">
          Saving isn&apos;t switched on yet. The database step (confirmed_fencers.sql) has to be run first.
        </p>
      )}
      {saved && (
        <p role="status" className="mt-4 rounded-lg border border-green-300 bg-green-50 p-3 text-base font-semibold text-green-900">
          Saved. {saved} now shows as confirmed.
        </p>
      )}
      {get("removed") && (
        <p role="status" className="mt-4 rounded-lg border border-green-300 bg-green-50 p-3 text-base font-semibold text-green-900">
          Done. They&apos;re back on the plain list.
        </p>
      )}
      <p className="mt-3 text-base text-neutral-700">
        Closest to {HOME_TOWN} first. Tap Ring, then Fill in what they said while you&apos;re talking.
      </p>

      <div className="mt-4 flex gap-2">
        <Link href="/dashboard/fencers" className={tab(show === "todo")}>
          To ring ({todoCount})
        </Link>
        <Link href="/dashboard/fencers?show=confirmed" className={tab(show === "confirmed")}>
          Confirmed ({confirmedCount})
        </Link>
      </div>
      <form method="get" className="mt-3 flex gap-2">
        {show === "confirmed" && <input type="hidden" name="show" value="confirmed" />}
        <input name="q" defaultValue={q} placeholder="Name, town or postcode" aria-label="Name, town or postcode" className="min-h-12 min-w-0 flex-1 rounded-lg border border-neutral-400 px-3 text-base" />
        <button type="submit" className="min-h-12 rounded-lg bg-neutral-900 px-4 text-base font-semibold text-white">
          Find
        </button>
      </form>

      <ul className="mt-4 space-y-3">
        {shown.map((e) => {
          const tel = formatPhoneHref(e.phone);
          return (
            <li key={e.id} className="rounded-xl border border-neutral-200 bg-white p-4">
              <p className="text-lg font-bold text-neutral-900 [overflow-wrap:anywhere]">{e.title}</p>
              <p className="text-base text-neutral-700">
                {[e.suburb ?? townFor(e.postcode) ?? e.postcode, distanceLabel(e.km)].filter(Boolean).join(", ")}
              </p>
              {e.confirmed_on && (
                <p className="mt-1 text-base font-semibold text-green-800">
                  ✓ Confirmed by phone, {plainDate(e.confirmed_on)}
                  {e.texts === "yes" ? ". Gets job texts." : e.texts === "stopped" ? ". Said stop to texts." : ". No job texts."}
                </p>
              )}
              {e.dontRing ? (
                <p className="mt-2 text-base font-bold text-red-800">Do not ring. They asked us not to.</p>
              ) : (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  {tel ? (
                    <a href={`tel:${tel}`} className="flex min-h-12 items-center justify-center rounded-lg border border-green-700 px-4 text-base font-bold text-green-800 sm:flex-1">
                      Ring {e.phone}
                    </a>
                  ) : (
                    <span className="flex min-h-12 items-center px-1 text-base text-neutral-600 sm:flex-1">No number found</span>
                  )}
                  <Link href={`/dashboard/fencers/${e.id}`} className="flex min-h-12 items-center justify-center rounded-lg bg-green-700 px-4 text-base font-bold text-white sm:flex-1">
                    {e.confirmed_on ? "Change details" : "Fill in what they said"}
                  </Link>
                </div>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="rounded-xl border border-dashed border-neutral-300 p-5 text-base text-neutral-700">
            {q ? "Nobody matches that." : show === "confirmed" ? "Nobody confirmed yet." : "Everyone's been rung."}
          </li>
        )}
      </ul>
      {matching.length > PAGE_SIZE && (
        <nav aria-label="Pages" className="mt-4 flex justify-between text-base">
          {page > 1 ? <Link href={link({ page: String(page - 1) })} className="underline">← Closer</Link> : <span />}
          {page * PAGE_SIZE < matching.length && <Link href={link({ page: String(page + 1) })} className="underline">Further away →</Link>}
        </nav>
      )}
    </div>
  );
}
