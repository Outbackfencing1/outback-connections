// lib/conversions.ts
// Ad-platform conversion events for the two things we pay to drive:
//   job_posted         a farmer posted a job (fencing request or hiring)
//   contractor_signup  a contractor created an account from the contractor door
//
// The site loads NO ad or analytics tags today, and the cookies notice
// promises it won't without a consent banner (app/cookies/page.tsx). So this
// only calls gtag / fbq when something else has already put them on the page;
// otherwise it does nothing. The first-party record of every conversion (with
// its utm_ tags) is written on the server, so the numbers exist either way.
//
// Event names follow each platform's standard events, so they can be marked
// as conversions without custom mapping:
//   GA4:  generate_lead (job_posted), sign_up (contractor_signup)
//   Meta: Lead (job_posted), CompleteRegistration (contractor_signup)

export type ConversionName = "job_posted" | "contractor_signup";

type Gtag = (command: "event", name: string, params?: Record<string, unknown>) => void;
type Fbq = (command: "track", name: string, params?: Record<string, unknown>, opts?: { eventID?: string }) => void;

export type ConversionTargets = { gtag?: Gtag; fbq?: Fbq };

export const GA4_EVENT: Record<ConversionName, string> = {
  job_posted: "generate_lead",
  contractor_signup: "sign_up",
};

export const META_EVENT: Record<ConversionName, string> = {
  job_posted: "Lead",
  contractor_signup: "CompleteRegistration",
};

/**
 * Fire the event on whichever tags exist. Returns which ones were called
 * (for tests and for a console note when neither is present).
 * `reference` is passed as the dedupe id (GA4 transaction-style param,
 * Meta eventID) so a later server-side Conversions API send can be matched.
 */
export function fireConversion(
  name: ConversionName,
  params: { reference: string; category?: string },
  targets: ConversionTargets
): { ga4: boolean; meta: boolean } {
  const out = { ga4: false, meta: false };
  const common = {
    event_category: name,
    reference: params.reference,
    ...(params.category ? { category: params.category } : {}),
  };
  if (typeof targets.gtag === "function") {
    try {
      targets.gtag("event", GA4_EVENT[name], { ...common, transaction_id: params.reference });
      out.ga4 = true;
    } catch {
      // a broken tag must never break the confirmation page
    }
  }
  if (typeof targets.fbq === "function") {
    try {
      targets.fbq("track", META_EVENT[name], { content_name: name, ...(params.category ? { content_category: params.category } : {}) }, { eventID: params.reference });
      out.meta = true;
    } catch {
      // ditto
    }
  }
  return out;
}
