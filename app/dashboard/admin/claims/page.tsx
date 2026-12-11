// /dashboard/admin/claims — admin review queue for claim-this-business requests.
// Approve promotes the business unclaimed -> claimed + links the user via
// business_members; reject closes the claim. Admins only.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { relativeTime } from "@/lib/format";
import { contactFromRawPayload } from "@/lib/private-contact";
import ClaimRowActions from "./ClaimRowActions";

export const metadata = {
  title: "Claim review — Outback Connections",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Biz = {
  id: string;
  trading_name: string | null;
  legal_name: string | null;
  postcode: string | null;
  state_code: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  website_url: string | null;
  abn: string | null;
  claim_status: string;
  source_platform: string | null;
};

type ClaimEvidence = {
  claimant_email?: string | null;
  role?: string | null;
  phone?: string | null;
  abn?: string | null;
  abr_entity_name?: string | null;
  note?: string | null;
  phone_matches_file?: boolean;
  email_matches_file?: boolean;
  domain_matches_file?: boolean;
  verification_reason?: string | null;
};

type Row = {
  id: string;
  status: string;
  method: string;
  created_at: string;
  claimant_user_id: string;
  evidence: ClaimEvidence | null;
  business: Biz | Biz[] | null;
};

export default async function ClaimsPage() {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/signin?next=/dashboard/admin/claims");

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (!profile?.is_admin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Claim review</h1>
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Admins only</p>
        </div>
        <p className="mt-8 text-sm">
          <Link href="/dashboard" className="underline">← Back to dashboard</Link>
        </p>
      </div>
    );
  }

  const { data } = await supabase
    .from("claims")
    .select(
      `id, status, method, created_at, claimant_user_id, evidence,
       business:businesses(id, trading_name, legal_name, postcode, state_code, contact_phone, contact_email, website_url, abn, claim_status, source_platform)`
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);

  const rows: Row[] = (data ?? []) as Row[];

  // The number to ring before approving. For an unclaimed business it is not
  // in the public columns; it lives in private listing_sources.raw_payload
  // (rule 2). Service role, admin-only page.
  const onFilePhone = new Map<string, string>();
  const admin = createAdminClient();
  const bizIdsWithoutPhone = Array.from(
    new Set(
      rows
        .map((r) => (Array.isArray(r.business) ? r.business[0] ?? null : r.business))
        .filter((b): b is Biz => !!b && !b.contact_phone)
        .map((b) => b.id)
    )
  );
  if (admin && bizIdsWithoutPhone.length > 0) {
    const { data: bizListings } = await admin
      .from("listings")
      .select("id, business_id")
      .in("business_id", bizIdsWithoutPhone);
    const listingToBiz = new Map<string, string>();
    for (const l of bizListings ?? []) {
      if (l.business_id) listingToBiz.set(l.id as string, l.business_id as string);
    }
    if (listingToBiz.size > 0) {
      const { data: sources } = await admin
        .from("listing_sources")
        .select("listing_id, raw_payload")
        .in("listing_id", Array.from(listingToBiz.keys()))
        .order("first_seen_at", { ascending: true });
      for (const s of sources ?? []) {
        const bizId = listingToBiz.get(s.listing_id as string);
        const phone = contactFromRawPayload(s.raw_payload).phone;
        if (bizId && phone && !onFilePhone.has(bizId)) onFilePhone.set(bizId, phone);
      }
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Claim review</h1>
        <Link href="/dashboard/admin/flags" className="text-sm underline">← Admin</Link>
      </div>
      <p className="mt-2 text-sm text-neutral-700">
        Pending claim-this-business requests. Only a claimant whose confirmed sign-in email is the business email, or is on the business&apos;s website domain, is auto-approved. Everything else lands here, including ABN and phone matches: both are public details, so ring the listed number before approving.
      </p>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-sm text-neutral-700">
          No pending claims.
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((r) => {
            const b = Array.isArray(r.business) ? r.business[0] ?? null : r.business;
            const name = b?.trading_name || b?.legal_name || "(unknown business)";
            const ev = r.evidence ?? {};
            return (
              <li
                key={r.id}
                className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm text-sm"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <Link
                      href={b ? `/profile/${b.id}` : "#"}
                      className="font-bold text-neutral-900 hover:text-green-800 hover:underline"
                    >
                      {name}
                    </Link>
                    <span className="ml-2 text-xs text-neutral-500">
                      {[b?.postcode, b?.state_code].filter(Boolean).join(" ") || "—"}
                    </span>
                  </div>
                  <span className="text-xs text-neutral-500">{relativeTime(r.created_at)}</span>
                </div>

                <div className="mt-2 rounded-lg border border-neutral-100 bg-neutral-50 p-3 text-xs text-neutral-700 space-y-1">
                  <p>
                    <strong>Claimant:</strong> {ev.claimant_email || r.claimant_user_id}
                    {ev.role ? ` (${ev.role})` : ""}
                  </p>
                  <p>
                    <strong>Submitted Phone:</strong> {ev.phone || "—"}{" "}
                    <span className="text-neutral-500">
                      (On file: {b?.contact_phone || (b ? onFilePhone.get(b.id) : null) || "—"})
                    </span>{" "}
                    {ev.phone_matches_file && (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-900">
                        ✓ Matches phone on file
                      </span>
                    )}
                  </p>
                  {ev.abn && (
                    <p>
                      <strong>Submitted ABN:</strong> {ev.abn}
                      {ev.abr_entity_name ? ` — ${ev.abr_entity_name}` : ""}
                    </p>
                  )}
                  {ev.note && (
                    <p>
                      <strong>Note:</strong> &ldquo;{ev.note}&rdquo;
                    </p>
                  )}
                  <p className="text-[11px] text-neutral-500">
                    Method: {r.method}
                    {ev.verification_reason ? ` · ${ev.verification_reason}` : ""}
                  </p>
                </div>

                <div className="mt-3">
                  <ClaimRowActions claimId={r.id} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-10 text-xs text-neutral-500">
        <Link href="/dashboard" className="underline">← Back to dashboard</Link>
      </p>
    </div>
  );
}
