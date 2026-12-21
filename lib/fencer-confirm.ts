// lib/fencer-confirm.ts
// The rules for the staff "Confirmed by phone" form. Pure, so tests run the
// real thing. The action (app/dashboard/fencers/[listingId]/actions.ts) adds
// the staff check, the photo upload and the saving.
import { AU_MOBILE_ERROR, parseAuMobile, phoneKey } from "@/lib/au-mobile";
import { isSkill, SKILL_OPTIONS, TRAVEL_OPTIONS } from "@/lib/fencers";
import { knownPostcode } from "@/lib/postcode-coords";

export const MAX_FENCER_PHOTOS = 6;

export type ConfirmInput = {
  confirmed_on?: unknown;
  skills?: unknown[];
  base_postcode?: unknown;
  travel_km?: unknown;
  work?: unknown;
  booked_until?: unknown;
  show_phone?: unknown;
  public_phone?: unknown;
  text_ok?: unknown;
  text_mobile?: unknown;
  photos_ok?: unknown;
  notes?: unknown;
  /** Photos on the form after this save: kept ones plus new ones. */
  photoCount: number;
};

export type ConfirmValue = {
  confirmed_on: string;
  skills: string[];
  base_postcode: string;
  travel_km: number;
  taking_work: boolean;
  booked_until: string | null;
  public_phone: string | null;
  /** +614... when they said yes to job texts, else null. */
  text_mobile: string | null;
  notes: string | null;
};

export type ConfirmCheck =
  | { ok: true; value: ConfirmValue }
  | { ok: false; errors: Record<string, string> };

const t = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const isDate = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "02 6361 2345" / "0412 345 678" / "1300 123 456", or null if it isn't a phone number. */
export function displayPhone(input: unknown): string | null {
  const mobile = parseAuMobile(input);
  if (mobile) return mobile.display;
  const d = phoneKey(input);
  if (!d) return null;
  if (/^0[2378]\d{8}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (/^1[38]00\d{6}$/.test(d)) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (/^13\d{4}$/.test(d)) return `${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}`;
  return null;
}

export function checkConfirm(input: ConfirmInput, today: string): ConfirmCheck {
  const errors: Record<string, string> = {};

  const confirmed_on = t(input.confirmed_on);
  if (!isDate(confirmed_on)) errors.confirmed_on = "Pick the day you rang them.";
  else if (confirmed_on > today) errors.confirmed_on = "That day hasn't happened yet.";
  else if (daysBetween(confirmed_on, today) > 60) {
    errors.confirmed_on = "That's more than 60 days ago. Ring them again first.";
  }

  const ticked = new Set((input.skills ?? []).filter(isSkill) as string[]);
  const skills = SKILL_OPTIONS.map((s) => s.slug as string).filter((s) => ticked.has(s));
  if (skills.length === 0) errors.skills = "Tick at least one kind of fencing.";

  const base_postcode = t(input.base_postcode);
  if (!/^\d{4}$/.test(base_postcode)) errors.base_postcode = "Enter the 4-digit postcode they work from.";
  else if (!knownPostcode(base_postcode)) {
    errors.base_postcode = "We can't work out distances from that postcode yet. Use the nearest bigger town.";
  }

  const travel_km = Number(t(input.travel_km));
  if (!(TRAVEL_OPTIONS as readonly number[]).includes(travel_km)) errors.travel_km = "Pick how far they travel.";

  const work = t(input.work);
  const until = t(input.booked_until);
  if (!["yes", "booked", "no"].includes(work)) errors.work = "Pick one.";
  if (work === "booked" && (!isDate(until) || until <= today)) {
    errors.booked_until = "Pick the day they're free again.";
  }

  let public_phone: string | null = null;
  if (t(input.show_phone) === "yes") {
    public_phone = displayPhone(t(input.public_phone));
    if (!public_phone) errors.public_phone = "Enter the number they said we can show, with the area code.";
  }

  let text_mobile: string | null = null;
  if (t(input.text_ok) === "yes") {
    text_mobile = parseAuMobile(input.text_mobile)?.e164 ?? null;
    if (!text_mobile) errors.text_mobile = AU_MOBILE_ERROR;
  }

  if (input.photoCount > MAX_FENCER_PHOTOS) errors.photos = `Six photos at most. Take ${input.photoCount - MAX_FENCER_PHOTOS} off.`;
  else if (input.photoCount > 0 && t(input.photos_ok) !== "yes") {
    errors.photos = "Tick the box to say the fencer sent these photos and is happy for us to show them.";
  }

  const notes = t(input.notes);
  if (notes.length > 2000) errors.notes = "Keep notes under 2000 characters.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      confirmed_on,
      skills,
      base_postcode,
      travel_km,
      taking_work: work !== "no",
      booked_until: work === "booked" ? until : null,
      public_phone,
      text_mobile,
      notes: notes || null,
    },
  };
}
