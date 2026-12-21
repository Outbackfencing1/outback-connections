// lib/job-form.ts
// Is the no-account fencing job form (/post/fencing-job) open, and where do
// "post a job" links point? The form proves a mobile with a texted code, so it
// can't be open to the public while texts are off.
//
//   practice  draft previews: code shown on screen, nothing saved or sent
//   test      SMS_MODE=test: works end to end, only for numbers on the test list
//   closed    everyone else is sent to the existing request form
import { FENCING_CATEGORY } from "@/lib/fencers";
import { isPracticeMode } from "@/lib/practice-mode";
import { smsMode } from "@/lib/sms-policy";

type Env = Record<string, string | undefined>;
export type JobFormState = "practice" | "test" | "closed";

export const JOB_FORM_PATH = "/post/fencing-job";
export const REQUEST_FORM_PATH = `/post/service/request?category=${FENCING_CATEGORY}`;

export function jobFormState(env: Env = process.env): JobFormState {
  if (isPracticeMode(env)) return "practice";
  return smsMode(env) === "test" ? "test" : "closed";
}

/**
 * Public links. In test mode they still go to the existing form: a farmer who
 * isn't on the test list couldn't get a code.
 */
export function postFencingJobHref(env: Env = process.env): string {
  return jobFormState(env) === "practice" ? JOB_FORM_PATH : REQUEST_FORM_PATH;
}
