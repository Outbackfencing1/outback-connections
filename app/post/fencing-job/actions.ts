"use server";

// A farmer posts a fencing job with no account. Two calls: startJob saves it
// and texts a code; finishJob checks the code and tells the fencers.
//
// Safety: honeypot, 5 posts an hour per connection, 3 a day per mobile, 3 codes
// a job, 5 guesses a code (checked in the database), lockdown respected, consent
// kept with time and IP. Texts go through lib/sms.ts, which is off by default.
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/fencer-store";
import { pickFencers, sydneyDate } from "@/lib/fencers";
import { checkJobPost, cleanCode, CODE_MINUTES, MAX_CODE_SENDS } from "@/lib/fencing-job-intake";
import { matchJob, pastResult, type JobResult } from "@/lib/fencing-job-match";
import { jobFormState } from "@/lib/job-form";
import { getLockdownState } from "@/lib/lockdown";
import { PRACTICE_CODE, PRACTICE_JOB_ID } from "@/lib/practice-mode";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { sampleCandidates } from "@/lib/sample-fencers";
import { hashCode, newCode, newShortToken } from "@/lib/short-token";
import { sendText } from "@/lib/sms";
import { codeText, type SmsStatus } from "@/lib/sms-policy";
import { createAdminClient } from "@/lib/supabase/admin";

type Errors = Record<string, string>;
export type StartResult = { ok: true; jobId: string; mobile: string } | { ok: false; errors: Errors };
export type ResendResult = { ok: boolean; message: string };
export type FinishResult = { ok: true; result: JobResult } | { ok: false; message: string; startAgain?: boolean };

const HELP = "help@outbackconnections.com.au";
const CLOSED = "This form isn't open yet. Use the request form instead.";
const TROUBLE = `Something went wrong at our end. Try again, or email ${HELP}.`;
const TEST_ONLY = "Texts are only switched on for our own test phones right now, so we can't send you a code yet.";
const PER_IP_HOUR = 5;
const PER_MOBILE_DAY = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const no = (message: string): { ok: false; errors: Errors } => ({ ok: false, errors: { _: message } });
const inMinutes = (n: number): string => new Date(Date.now() + n * 60_000).toISOString();

function codeProblem(status: SmsStatus): string | null {
  if (status === "sent") return null;
  if (status === "blocked_not_test" || status === "off") return TEST_ONLY;
  if (status === "blocked_cap") return `We've hit today's limit on texts. Try tomorrow, or email ${HELP}.`;
  return "The code didn't send. Check the number and try again.";
}

export async function startJob(formData: FormData): Promise<StartResult> {
  const state = jobFormState();
  if (state === "closed") return no(CLOSED);
  const checked = checkJobPost({
    skill: formData.get("skill"),
    details: formData.get("details"),
    postcode: formData.get("postcode"),
    mobile: formData.get("mobile"),
    consent: formData.get("consent"),
    website: formData.get("website"),
  });
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const v = checked.value;
  if (state === "practice") return { ok: true, jobId: PRACTICE_JOB_ID, mobile: v.mobile.display };
  // Bots fill the hidden field. Pretend it worked; write nothing.
  if (checked.honeypot) return { ok: true, jobId: randomUUID(), mobile: v.mobile.display };

  if ((await getLockdownState()).active) return no("New posts are paused for now. Try again later.");
  const admin = createAdminClient();
  if (!admin) return no(TROUBLE);

  const h = await headers();
  const ip = clientIpFromHeaders(h);
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  if (ip) {
    const { count, error } = await admin
      .from("fencing_jobs")
      .select("id", { count: "exact", head: true })
      .eq("consent_ip", ip)
      .gte("created_at", since(60 * 60 * 1000));
    if (!error && (count ?? 0) >= PER_IP_HOUR) return no(`That's a few posts in a short time. Try again in an hour, or email ${HELP}.`);
  }
  // This one fails closed: it's what stops someone sending codes to a stranger.
  const { count: byMobile, error: mobileError } = await admin
    .from("fencing_jobs")
    .select("id", { count: "exact", head: true })
    .eq("mobile", v.mobile.e164)
    .gte("created_at", since(24 * 60 * 60 * 1000));
  if (mobileError) {
    if (isMissingTable(mobileError)) return no(CLOSED);
    console.error("[fencing-job] mobile count failed:", mobileError.message);
    return no(TROUBLE);
  }
  if ((byMobile ?? 0) >= PER_MOBILE_DAY) return no(`That number has posted ${PER_MOBILE_DAY} jobs today. Try again tomorrow, or email ${HELP}.`);

  const jobId = randomUUID();
  const code = newCode();
  const code_hash = hashCode(jobId, code);
  if (!code_hash) {
    console.error("[fencing-job] URL_SIGNING_SECRET not set");
    return no(TROUBLE);
  }
  const { error } = await admin.from("fencing_jobs").insert({
    id: jobId,
    skill: v.skill,
    details: v.details,
    postcode: v.postcode,
    mobile: v.mobile.e164,
    consent_ip: ip,
    user_agent: h.get("user-agent")?.slice(0, 400) ?? null,
    code_hash,
    code_expires_at: inMinutes(CODE_MINUTES),
    code_sends: 1,
    followup_token: newShortToken(),
  });
  if (error) {
    console.error("[fencing-job] not saved:", error.message);
    return no(TROUBLE);
  }
  const problem = codeProblem(await sendText(admin, { kind: "code", to: v.mobile.e164, body: codeText(code), jobId }));
  if (problem) return no(problem);
  return { ok: true, jobId, mobile: v.mobile.display };
}

export async function resendCode(jobId: string): Promise<ResendResult> {
  const state = jobFormState();
  if (state === "practice") return { ok: true, message: `Practice code: ${PRACTICE_CODE}` };
  const admin = state === "closed" || !UUID.test(String(jobId)) ? null : createAdminClient();
  if (!admin) return { ok: false, message: "Start again to get a new code." };
  const { data: job } = await admin.from("fencing_jobs").select("id, mobile, status, code_sends").eq("id", jobId).maybeSingle();
  if (!job?.mobile || job.status !== "awaiting_code") return { ok: false, message: "Start again to get a new code." };
  if (job.code_sends >= MAX_CODE_SENDS) return { ok: false, message: `We've sent ${MAX_CODE_SENDS} codes. Check the number, or email ${HELP}.` };

  const code = newCode();
  const { data: claimed } = await admin
    .from("fencing_jobs")
    .update({
      code_hash: hashCode(jobId, code),
      code_expires_at: inMinutes(CODE_MINUTES),
      code_attempts: 0,
      code_sends: job.code_sends + 1,
    })
    .eq("id", jobId)
    .eq("status", "awaiting_code")
    // Two taps at once: only one of them sends.
    .eq("code_sends", job.code_sends)
    .select("id");
  if (!claimed?.length) return { ok: false, message: "A new code is already on its way." };
  const problem = codeProblem(await sendText(admin, { kind: "code", to: job.mobile, body: codeText(code), jobId }));
  return problem ? { ok: false, message: problem } : { ok: true, message: "New code sent. Use the latest one." };
}

export async function finishJob(input: { jobId: string; code: string; skill?: string; postcode?: string }): Promise<FinishResult> {
  const code = cleanCode(input?.code);
  if (!code) return { ok: false, message: "The code is six digits." };
  const state = jobFormState();
  if (state === "closed") return { ok: false, message: CLOSED, startAgain: true };
  if (state === "practice") {
    if (code !== PRACTICE_CODE) return { ok: false, message: "That's not the code. Check it and try again." };
    return { ok: true, result: practiceResult(input.skill ?? "", input.postcode ?? "") };
  }

  const jobId = String(input.jobId);
  const admin = UUID.test(jobId) ? createAdminClient() : null;
  if (!admin) return { ok: false, message: TROUBLE };
  const hash = hashCode(jobId, code);
  if (!hash) return { ok: false, message: TROUBLE };
  const { data: verdict, error } = await admin.rpc("check_fencing_job_code", { p_job_id: jobId, p_code_hash: hash });
  if (error) {
    console.error("[fencing-job] code check failed:", error.message);
    return { ok: false, message: TROUBLE };
  }
  switch (verdict) {
    case "ok":
      return runMatch(admin, jobId);
    case "used": {
      // The first answer got lost on a patchy connection: show it again.
      const past = await pastResult(admin, jobId);
      return past ? { ok: true, result: past } : { ok: false, message: TROUBLE };
    }
    case "expired":
      return { ok: false, message: "That code has run out. Get a new one below." };
    case "locked":
      return { ok: false, message: "Too many wrong tries. Get a new code below." };
    default:
      return { ok: false, message: "That's not the code. Check it and try again." };
  }
}

async function runMatch(admin: SupabaseClient, jobId: string): Promise<FinishResult> {
  const { data: job } = await admin
    .from("fencing_jobs")
    .select("id, reference, skill, details, postcode, mobile")
    .eq("id", jobId)
    .maybeSingle();
  if (!job?.mobile) return { ok: false, message: TROUBLE };
  return { ok: true, result: await matchJob(admin, job) };
}

/** The real matching rules, run on made-up fencers. Nothing saved or sent. */
function practiceResult(skill: string, postcode: string): JobResult {
  const pick = pickFencers({ skill: skill === "not_sure" ? null : skill, postcode }, sampleCandidates(), sydneyDate());
  return {
    reference: "JOB-PRACTICE",
    outcome: pick.enough ? "told" : "we_ring",
    fencers: pick.chosen.map((m) => ({ title: m.fencer.title, distance_km: m.distance_km })),
  };
}
