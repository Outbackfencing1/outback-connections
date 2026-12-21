// lib/practice-mode.ts
// Draft previews run in practice mode: made-up sample fencers, a job form that
// shows its code on screen, and no saving, texting or emailing from the new
// fencing screens. A preview may be connected to the live database, so
// anything new that writes checks this first.
//
// Production is never in practice mode. On a laptop it is off unless
// SAMPLE_FENCERS=1.

type Env = Record<string, string | undefined>;

export function isPracticeMode(env: Env = process.env): boolean {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "preview";
  return env.SAMPLE_FENCERS === "1";
}

/** The code the practice job form shows on screen and accepts. */
export const PRACTICE_CODE = "123456";
export const PRACTICE_JOB_ID = "practice";
export const PRACTICE_TOKEN = "practice";
