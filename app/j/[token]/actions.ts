"use server";

// The farmer's answer to "did your fencing job get done?". The link in the text
// is the only key: 12 random characters, tied to one job. They can change their
// answer for 60 days after we asked.
import { checkOutcome } from "@/lib/fencing-job-intake";
import { isPracticeMode, PRACTICE_TOKEN } from "@/lib/practice-mode";
import { isShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { ANSWER_DAYS } from "./window";

export type OutcomeResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function saveOutcome(formData: FormData): Promise<OutcomeResult> {
  const checked = checkOutcome({
    outcome: formData.get("outcome"),
    metres: formData.get("metres"),
    cost: formData.get("cost"),
  });
  if (!checked.ok) return checked;
  const token = String(formData.get("token") ?? "");
  if (isPracticeMode() && token === PRACTICE_TOKEN) return { ok: true };

  const admin = isShortToken(token) ? createAdminClient() : null;
  if (!admin) return { ok: false, errors: { _: "That link isn't right. Check the text we sent." } };
  const { data, error } = await admin
    .from("fencing_jobs")
    .update({
      outcome: checked.value.outcome,
      outcome_metres: checked.value.metres,
      outcome_cost: checked.value.cost,
      outcome_at: new Date().toISOString(),
    })
    .eq("followup_token", token)
    .gte("followup_sent_at", new Date(Date.now() - ANSWER_DAYS * 86_400_000).toISOString())
    .select("id");
  if (error) {
    console.error("[outcome] not saved:", error.message);
    return { ok: false, errors: { _: "That didn't save. Try again in a minute." } };
  }
  if (!data?.length) return { ok: false, errors: { _: "This link has run out. Thanks anyway." } };
  return { ok: true };
}
