"use server";

import { revalidatePath } from "next/cache";
import { isPracticeMode } from "@/lib/practice-mode";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";

/** Our team rang around for this farmer. Takes it off the "needs us" list. */
export async function markSorted(formData: FormData): Promise<void> {
  if (isPracticeMode()) return;
  const access = await getStaffAccess();
  if (!access.ok) return;
  const id = String(formData.get("id") ?? "");
  const admin = /^[0-9a-f-]{36}$/i.test(id) ? createAdminClient() : null;
  if (!admin) return;
  const { error } = await admin
    .from("fencing_jobs")
    .update({ status: "closed" })
    .eq("id", id)
    .in("status", ["needs_help", "verified"]);
  if (error) console.error("[fencing-jobs] not closed:", error.message);
  revalidatePath("/dashboard/admin/fencing-jobs");
}
