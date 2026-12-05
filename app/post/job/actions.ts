"use server";

import { redirect } from "next/navigation";
import { pickUtm } from "@/lib/utm";
import {
  checkPostingGuard,
  checkPostingRateLimit,
  formDataToRecord,
  getLatestPolicyVersionId,
  honeypotTripped,
  insertListing,
  jobSchema,
  PENDING_VERIFICATION_CONFIRMATION,
  setFlash,
  valuesFrom,
  zodErrorsToMap,
  type ActionResult,
} from "@/lib/posting";

export async function postJob(formData: FormData): Promise<ActionResult> {
  const guard = await checkPostingGuard();
  if (!guard.ok) {
    return { ok: false, errors: { _: guard.message } };
  }

  if (honeypotTripped(formData)) {
    // Silent: pretend success
    redirect("/dashboard/listings");
  }

  const raw = formDataToRecord(formData);
  const parsed = jobSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: zodErrorsToMap(parsed.error),
      values: valuesFrom(formData),
    };
  }
  const data = parsed.data;

  const rl = await checkPostingRateLimit(guard.userId);
  if (!rl.ok) {
    return {
      ok: false,
      errors: { _: rl.message },
      values: valuesFrom(formData),
    };
  }

  const policyId = await getLatestPolicyVersionId();
  if (!policyId) {
    return {
      ok: false,
      errors: { _: "The site isn't ready to accept listings just now. Try again shortly." },
    };
  }

  const result = await insertListing(
    {
      user_id: guard.userId,
      kind: "job",
      category_id: data.category_id,
      title: data.title,
      description: data.description,
      postcode: data.postcode,
      contact_email: data.contact_email || null,
      contact_phone: data.contact_phone || null,
      contact_best_time: data.contact_best_time || null,
      policy_version_id: policyId,
      state: null,
      user_email: guard.email,
      abn: data.abn || null,
      email_verified: guard.emailVerified,
      account_age_days: guard.accountAgeDays,
      utm: pickUtm(formData) as Record<string, string>,
    },
    "job_details",
    {
      direction: data.direction,
      work_type: data.work_type ?? null,
      pay_type: data.pay_type ?? null,
      pay_amount: data.pay_amount ?? null,
      start_date: data.start_date ?? null,
      duration_text: data.duration_text || null,
      accommodation_provided: data.accommodation_provided,
      tickets: data.tickets,
      travel_willingness: data.travel_willingness ?? null,
      experience_years: data.experience_years ?? null,
    }
  );

  if (!result.ok) {
    return {
      ok: false,
      errors: { _: result.message },
      values: valuesFrom(formData),
    };
  }

  await setFlash(
    result.pendingVerification
      ? PENDING_VERIFICATION_CONFIRMATION
      : data.direction === "available_for_work"
        ? `Skills profile posted: ${data.title}`
        : `Job posted: ${data.title}`
  );
  redirect("/dashboard/listings");
}
