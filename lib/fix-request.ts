// lib/fix-request.ts
// "Fix or remove this page", from the business, with no account. Pure rules.
export const FIX_KINDS = [
  { value: "take_down", label: "Take my page down" },
  { value: "hide_number", label: "Take my phone number off" },
  { value: "fix", label: "Something's wrong on it" },
] as const;
export type FixKind = (typeof FIX_KINDS)[number]["value"];

export type FixAsk = { kind: FixKind; message: string | null; reply_to: string | null };

const t = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function checkFix(input: { kind?: unknown; message?: unknown; reply_to?: unknown }): { ok: true; value: FixAsk } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const kind = FIX_KINDS.find((k) => k.value === t(input.kind))?.value;
  const message = t(input.message);
  const reply_to = t(input.reply_to);
  if (!kind) errors.kind = "Pick one.";
  if (kind === "fix" && message.length < 3) errors.message = "Tell us what's wrong.";
  if (message.length > 1000) errors.message = "Keep it under 1,000 letters.";
  if (reply_to.length > 120) errors.reply_to = "Just a phone number or an email.";
  if (!kind || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { kind, message: message || null, reply_to: reply_to || null } };
}
