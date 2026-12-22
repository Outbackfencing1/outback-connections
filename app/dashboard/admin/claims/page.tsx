// /dashboard/admin/claims — admin review queue for claim-this-business requests.
// Approve promotes the business unclaimed -> claimed + links the user via
// business_members; reject closes the claim. Admins only.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { relativeTime } from "@/lib/format";
import { contactFromRawPayloads, type PrivateContact } from "@/lib/private-contact";
import { evaluateClaimAutoVerification, type ClaimVerificationDecision } from "@/lib/trust";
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

// The claimant can write this row themselves, so it is only what they SAY.
// Never show a match or an email from it as if we had checked it.
type ClaimEvidence = Record<string, unknown>;
const said = (evidence: ClaimEvidence | null, key: string): string | null => {
  const value = evidence?.[key];
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 500) : null;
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
  const businessOf = (r: Row) => (Array.isArray(r.business) ? r.business[0] ?? null : r.business);
  const onFile = new Map<string, PrivateContact>();
  const checks = new Map<string, { email: string | null; confirmed: boolean; decision: ClaimVerificationDecision }>();
  const admin = createAdminClient();
  if (admin && rows.length > 0) {
    const bizIds = Array.from(new Set(rows.map((r) => businessOf(r)?.id).filter((id): id is string => !!id)));
    const { data: bizListings } = await admin
      .from("listings")
      .select("id, business_id")
      .in("business_id", bizIds);
    const listingToBiz = new Map<string, string>(
      (bizListings ?? []).map((l) => [l.id as string, l.business_id as string])
    );
    const payloads = new Map<string, unknown[]>();
    if (listingToBiz.size > 0) {
      const { data: sources } = await admin
        .from("listing_sources")
        .select("listing_id, raw_payload")
        .in("listing_id", Array.from(listingToBiz.keys()))
        .order("first_seen_at", { ascending: true });
      for (const s of sources ?? []) {
        const bizId = listingToBiz.get(s.listing_id as string);
        if (bizId) payloads.set(bizId, [...(payloads.get(bizId) ?? []), s.raw_payload]);
      }
    }
    for (const r of rows) {
      const b = businessOf(r);
      if (!b) continue;
      const stored = contactFromRawPayloads(payloads.get(b.id) ?? []);
      onFile.set(b.id, {
        phone: b.contact_phone ?? stored.phone,
        email: b.contact_email ?? stored.email,
      });
    }
    // Who is really asking comes from the sign-in system.
    await Promise.all(
      rows.map(async (r) => {
        const { data: account, error } = await admin.auth.admin.getUserById(r.claimant_user_id);
        if (error || !account?.user) return;
        const b = businessOf(r);
        const contact = b ? onFile.get(b.id) : null;
        const email = account.user.email ?? null;
        const confirmed = Boolean(account.user.email_confirmed_at);
        checks.set(r.id, {
          email,
          confirmed,
          decision: evaluateClaimAutoVerification({
            claimantEmail: email,
            claimantEmailVerified: confirmed,
            businessEmail: contact?.email,
            businessWebsite: b?.website_url,
            businessPhone: contact?.phone,
            businessAbn: null,
            businessName: b?.trading_name || b?.legal_name,
            submittedPhone: said(r.evidence, "phone"),
          }),
        });
      })
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Claim review</h1>
        <Link href="/dashboard/admin/flags" className="text-sm underline">← Admin</Link>
      </div>
      <p className="mt-2 text-sm text-neutral-700">
        Pending claim-this-business requests. Only a claimant whose confirmed sign-in email is the business email, or is on the business&apos;s website domain, is auto-approved. Everything else lands here. A phone number or ABN they typed is public, so ring the number on file before approving.
      </p>

      {rows.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-sm text-neutral-700">
          No pending claims.
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((r) => {
            const b = businessOf(r);
            const check = checks.get(r.id);
            const typedPhone = said(r.evidence, "phone");
            const role = said(r.evidence, "role");
            const note = said(r.evidence, "note");
            const typedAbn = (said(r.evidence, "abn") ?? said(r.evidence, "abn_unconfirmed") ?? "").replace(/\D/g, "");
            const name = b?.trading_name || b?.legal_name || "(unknown business)";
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
                    <strong>Signed in as:</strong>{" "}
                    {check
                      ? `${check.email ?? "(no email)"} (${check.confirmed ? "confirmed" : "NOT confirmed"})`
                      : "couldn't look up this account, don't approve yet"}
                  </p>
                  <p>
                    <strong>Number to ring (on file):</strong> {(b && onFile.get(b.id)?.phone) || "none on file"}
                  </p>
                  <p>
                    <strong>They typed:</strong> {typedPhone ?? "no phone"}
                    {role ? `, ${role}` : ""}
                    {check?.decision.phoneMatchesFile ? " (same as the number on file, which is public)" : ""}
                  </p>
                  {typedAbn && (
                    <p>
                      <strong>ABN they typed:</strong> {typedAbn}{" "}
                      <a
                        href={`https://abr.business.gov.au/ABN/View?abn=${typedAbn}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        Look it up
                      </a>
                    </p>
                  )}
                  {note && (
                    <p>
                      <strong>Note:</strong> &ldquo;{note}&rdquo;
                    </p>
                  )}
                  {check && <p className="text-[11px] text-neutral-500">{check.decision.reason}</p>}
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
