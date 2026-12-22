// lib/job-messages.ts
// The messages already written for people. They open in the farmer's or
// fencer's own messages app and go from their own number. We never send a text.
import type { ConfirmedFencer } from "@/lib/fencers";
import type { FenceTypeSlug } from "@/lib/fencing-job";
import { CALL_PARTS, price, timingPhrase, type JobReply } from "@/lib/fencing-job-intake";
import { townFor } from "@/lib/postcode-coords";

const WORK: Record<FenceTypeSlug, string> = {
  hinge_joint: "stock fence",
  fixed_knot_exclusion: "exclusion fence",
  plain_barbed_wire: "plain and barbed wire fence",
  electric_subdivision: "electric fence",
  cattle_sheep_yards: "yards and gates",
  boundary_repairs: "fence repairs and clearing",
};

export type JobWords = { skill: string | null; postcode: string; metres: number | null; timing: string };

const work = (skill: string | null): string =>
  skill && Object.hasOwn(WORK, skill) ? WORK[skill as FenceTypeSlug] : "fencing";

export const placeOf = (postcode: string): string => [townFor(postcode), postcode].filter(Boolean).join(" ");

/** "about 800 m of stock fence" */
export function jobWork(job: Pick<JobWords, "skill" | "metres">): string {
  return job.metres ? `about ${job.metres.toLocaleString("en-AU")} m of ${work(job.skill)}` : work(job.skill);
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** What the farmer's text to a fencer says. */
export function farmerText(job: JobWords, url: string): string {
  return `G'day, I'm after a fencer for ${jobWork(job)} near ${placeOf(job.postcode)}, ${timingPhrase(job.timing)}. Can you do it? Tap here to say yes and give a price or a time to ring. No sign-in: ${url}`;
}

/** "Tuesday 5 January" */
export function plainDay(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...o }).format(d);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

const callPart = (slug: string): string => CALL_PARTS.find((p) => p.slug === slug)?.phrase ?? "";

/** "$9,600 for the job", "$12 a metre", "Will ring Tuesday 5 January, in the morning" */
export function replyLine(r: JobReply): string {
  if (r.kind === "price") return `${price(r.price)} ${r.per === "metre" ? "a metre" : "for the job"}`;
  return `Will ring ${plainDay(r.on)}, ${callPart(r.part)}`;
}

/** What the fencer sends back in the farmer's message thread. */
export function replyText(job: JobWords, r: JobReply): string {
  const start = `G'day, I can do the fencing near ${placeOf(job.postcode)}.`;
  if (r.kind === "price") return `${start} My price is ${replyLine(r)}.`;
  return `${start} I'll ring you ${plainDay(r.on)}, ${callPart(r.part)}.`;
}

/** What the fencer sends once it's built. Same link: on the farmer's phone it opens their own page. */
export function finishedText(url: string): string {
  return `G'day, the fence is finished. Can you tap this and put in the metres and what it cost? ${url}`;
}

/** Works on iPhone and Android: "?&body=" is the form both accept. */
export function smsHref(e164: string, body: string): string {
  return `sms:${e164}?&body=${encodeURIComponent(body)}`;
}

/** The words on a self-added fencer's own page. Only what they told us. */
export function selfDescription(f: Pick<ConfirmedFencer, "skills" | "travel_km"> & { postcode: string }): string {
  const kinds = f.skills.map(work);
  const list = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : kinds[0] ?? "fencing";
  return `${capital(list)} from ${placeOf(f.postcode)}. Travels up to ${f.travel_km} km. Added by the fencer.`;
}
