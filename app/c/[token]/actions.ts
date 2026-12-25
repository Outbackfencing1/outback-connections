"use server";

// One tap on the calendar: mark some days booked or free, or say it's all still
// right. The link in the address is the key.
import { revalidatePath } from "next/cache";
import { sydneyDate } from "@/lib/fencers";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDays, type WorkCalendar } from "@/lib/work-calendar";
import { calendarByToken, setWorkDays } from "@/lib/work-calendar-store";

export async function saveDays(token: string, days: string[], booked: boolean): Promise<{ ok: true; calendar: WorkCalendar | null } | { ok: false }> {
  const checked = checkDays(days, sydneyDate());
  if (!checked || typeof token !== "string" || typeof booked !== "boolean") return { ok: false };
  if (isPracticeMode()) return { ok: true, calendar: null };
  const admin = createAdminClient();
  const saved = admin && (await setWorkDays(admin, token, checked, booked));
  if (!admin || !saved) return { ok: false };
  const owner = await calendarByToken(admin, token);
  if (owner) revalidatePath(`/services/listing/${owner.slug}`);
  return { ok: true, calendar: saved };
}
