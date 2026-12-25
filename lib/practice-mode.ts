// lib/practice-mode.ts
// Draft previews run in practice mode: made-up sample fencers with numbers that
// ring nobody, and no saving or emailing from the new fencing screens. A preview
// may be connected to the live database, so anything new that writes checks this
// first.
//
// Production is never in practice mode. On a laptop it is off unless
// SAMPLE_FENCERS=1.

type Env = Record<string, string | undefined>;

export function isPracticeMode(env: Env = process.env): boolean {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "preview";
  return env.SAMPLE_FENCERS === "1";
}

/** The two private links on a draft. The job itself travels in the address. */
export const PRACTICE_FARMER = "practice-farmer";
export const PRACTICE_FENCER = "practice-fencer";
/** A job someone took off the jobs board. */
export const PRACTICE_TAKEN = "practice-taken";
/** The calendar on a draft. Taps stay on the screen. */
export const PRACTICE_CALENDAR = "practice-calendar";
