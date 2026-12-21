// /dashboard/fencers/<listing> — staff only. Fill in while on the phone.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { parseAuMobile } from "@/lib/au-mobile";
import { displayPhone } from "@/lib/fencer-confirm";
import { FENCING_CATEGORY, sydneyDate } from "@/lib/fencers";
import { townFor } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import { contactFromRawPayloads } from "@/lib/private-contact";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhoneHref } from "@/lib/trust";
import { NotAllowed, PracticeBar } from "../StaffGate";
import ConfirmForm, { type ConfirmDefaults } from "./ConfirmForm";

export const metadata = {
  title: "Confirm a fencer — Outback Connections",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

type Loaded = { title: string; where: string; phone: string | null; source: string | null; stopped: boolean; d: ConfirmDefaults };

function sampleLoaded(id: string): Loaded | null {
  const i = SAMPLE_FENCERS.findIndex((f) => f.listing_id === id);
  if (i < 0) return null;
  const f = SAMPLE_FENCERS[i];
  const phone = f.public_phone ?? "0491 570 158";
  const done = i < 2;
  return {
    title: f.title,
    where: `${f.suburb} ${f.postcode}`,
    phone,
    source: null,
    stopped: false,
    d: {
      listing_id: id,
      confirmed_on: done ? f.confirmed_on : "",
      skills: done ? f.skills : [],
      base_postcode: f.base_postcode,
      travel_km: done ? f.travel_km : null,
      work: done ? "yes" : null,
      booked_until: "",
      show_phone: done,
      public_phone: phone,
      text_ok: done,
      text_mobile: phone,
      photo_urls: done ? f.photo_urls : [],
      notes: "",
      already: done,
    },
  };
}

async function load(listingId: string): Promise<Loaded | "do_not_ring" | "failed" | null> {
  const admin = createAdminClient();
  if (!admin) return "failed";
  const { data: l } = await admin
    .from("listings")
    .select("id, title, postcode, business_id, source_url, business:businesses(suburb), category:categories!inner(slug)")
    .eq("id", listingId)
    .eq("kind", "service_offering")
    .eq("categories.slug", FENCING_CATEGORY)
    .maybeSingle();
  if (!l) return null;
  const [conf, priv, sources, outreach] = await Promise.all([
    admin.from("confirmed_fencers").select("*").eq("listing_id", listingId).maybeSingle(),
    admin.from("fencer_private").select("text_mobile, text_consent_at, text_stopped_at, notes").eq("listing_id", listingId).maybeSingle(),
    admin.from("listing_sources").select("raw_payload").eq("listing_id", listingId),
    l.business_id
      ? admin.from("business_outreach").select("outreach_status").eq("business_id", l.business_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (outreach.error) return "failed";
  if (outreach.data?.outreach_status === "do_not_contact") return "do_not_ring";

  const raw = contactFromRawPayloads((sources.data ?? []).map((s) => s.raw_payload)).phone;
  const phone = displayPhone(raw) ?? raw;
  const c = conf.data;
  const p = priv.data;
  const biz = Array.isArray(l.business) ? l.business[0] : l.business;
  const textOk = !!p?.text_consent_at && !p.text_stopped_at;
  return {
    title: l.title,
    where: [biz?.suburb ?? townFor(l.postcode), l.postcode].filter(Boolean).join(" "),
    phone,
    source: l.source_url ?? null,
    stopped: !!p?.text_stopped_at,
    d: {
      listing_id: l.id,
      confirmed_on: "",
      skills: c?.skills ?? [],
      base_postcode: c?.base_postcode ?? l.postcode,
      travel_km: c?.travel_km ?? null,
      work: !c ? null : !c.taking_work ? "no" : c.booked_until ? "booked" : "yes",
      booked_until: c?.booked_until ?? "",
      show_phone: !!c?.public_phone,
      public_phone: c?.public_phone ?? phone ?? "",
      text_ok: textOk,
      text_mobile: parseAuMobile(p?.text_mobile ?? "")?.display ?? parseAuMobile(phone ?? "")?.display ?? "",
      photo_urls: c?.photo_urls ?? [],
      notes: p?.notes ?? "",
      already: !!c,
    },
  };
}

export default async function ConfirmFencerPage({
  params,
  searchParams,
}: {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { listingId } = await params;
  const practice = isPracticeMode();
  let loaded: Awaited<ReturnType<typeof load>>;
  if (practice) {
    loaded = sampleLoaded(listingId);
  } else {
    const access = await getStaffAccess();
    if (!access.ok && access.reason === "not_signed_in") {
      redirect(`/signin?next=${encodeURIComponent(`/dashboard/fencers/${listingId}`)}`);
    }
    if (!access.ok) return <NotAllowed message={access.message} />;
    loaded = /^[0-9a-f-]{36}$/i.test(listingId) ? await load(listingId) : null;
  }
  if (!loaded) notFound();
  if (loaded === "do_not_ring") return <NotAllowed message="Do not ring. This business asked us not to contact them." />;
  if (loaded === "failed") return <NotAllowed message="Couldn't open their record just now. Try again in a minute." />;

  const today = sydneyDate();
  const tel = formatPhoneHref(loaded.phone);
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <Link href="/dashboard/fencers" className="text-base underline">
        ← Ring fencers
      </Link>
      {practice && <PracticeBar>Draft: made-up fencer. Try the form, nothing is saved.</PracticeBar>}
      {(await searchParams).problem && (
        <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-base font-semibold text-red-900">
          That didn&apos;t work. They&apos;re still on the confirmed list. Try again.
        </p>
      )}
      <h1 className="mt-3 text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{loaded.title}</h1>
      <p className="text-base text-neutral-700">{loaded.where}</p>
      {tel && (
        <a href={`tel:${tel}`} className="mt-3 flex min-h-12 items-center justify-center rounded-xl border-2 border-green-700 px-4 text-lg font-bold text-green-800">
          Ring {loaded.phone}
        </a>
      )}
      <p className="mt-3 text-base text-neutral-800">
        Say: &ldquo;Hi, I&apos;m ringing from Outback Connections, a free website where farmers find fencers. You&apos;re
        listed on it. Can I check a few details?&rdquo; If they say no, thank them and hang up.
      </p>
      {loaded.stopped && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-base text-amber-950">
          They stopped the job texts. Only tick question 5 again if they say yes on this call.
        </p>
      )}
      <ConfirmForm d={{ ...loaded.d, confirmed_on: loaded.d.confirmed_on || today }} today={today} />
    </div>
  );
}
