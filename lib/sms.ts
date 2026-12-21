// lib/sms.ts
// Sends one text, or holds it back and says why. Every attempt is written to
// sms_log. lib/sms-policy.ts decides; with the default settings nothing is ever
// sent. Uses Twilio's REST API over fetch, so no new dependency.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { maskCode, mayText, type SmsKind, type SmsStatus } from "@/lib/sms-policy";

export type SendTextInput = {
  kind: SmsKind;
  to: string;
  body: string;
  jobId?: string | null;
  listingId?: string | null;
};

export async function sendText(admin: SupabaseClient, input: SendTextInput): Promise<SmsStatus> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await admin
    .from("sms_log")
    .select("id", { count: "exact", head: true })
    .in("status", ["sent", "failed"])
    .gte("created_at", since);
  // If we can't count, assume we're at the limit: a text costs money.
  const sentToday = countError ? Number.POSITIVE_INFINITY : count ?? 0;

  const decision = mayText(input.to, sentToday);
  let status: SmsStatus;
  let providerId: string | null = null;
  let error: string | null = null;
  if (decision === "send") {
    const res = await twilio(input.to, input.body);
    status = res.ok ? "sent" : "failed";
    if (res.ok) providerId = res.id;
    else error = res.error;
  } else {
    status = decision;
  }

  const { error: logError } = await admin.from("sms_log").insert({
    kind: input.kind,
    to_mobile: input.to,
    body: input.kind === "code" ? maskCode(input.body) : input.body,
    status,
    provider_id: providerId,
    error,
    job_id: input.jobId ?? null,
    listing_id: input.listingId ?? null,
  });
  if (logError) console.error("[sms] log failed:", logError.message);
  if (status !== "sent") console.info(`[sms] ${input.kind} not sent: ${status}`);
  return status;
}

async function twilio(to: string, body: string): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (!sid || !token || !from) return { ok: false, error: "not_configured" };
  // Overridden only by the local fake (scripts/fake-supabase).
  const base = process.env.TWILIO_API_BASE || "https://api.twilio.com";
  const form = new URLSearchParams({ To: to, Body: body });
  form.set(from.startsWith("MG") ? "MessagingServiceSid" : "From", from);
  try {
    const res = await fetch(`${base}/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (!res.ok) return { ok: false, error: `${res.status} ${data.code ?? ""} ${data.message ?? ""}`.trim().slice(0, 300) };
    return { ok: true, id: data.sid ?? null };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}
