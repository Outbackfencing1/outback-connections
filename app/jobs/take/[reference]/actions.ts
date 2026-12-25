"use server";

import { revalidatePath } from "next/cache";
import { NOT_SURE } from "@/lib/fencing-job-intake";
import { boardJob, takeBoardJob } from "@/lib/job-board";
import { isPracticeMode, PRACTICE_TAKEN } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentWorker } from "@/lib/worker-link";

const WHY = {
  gone: "That job isn't open any more.",
  full: "Five people already have that one.",
  too_many: "That's five jobs today. Come back tomorrow for more.",
  trouble: "Something went wrong at our end. Try again in a minute.",
} as const;

export async function takeJob(reference: string): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  if (isPracticeMode()) {
    const j = await boardJob(null, reference);
    if (!j) return { ok: false, error: WHY.gone };
    const q = new URLSearchParams({ work: j.work, notes: j.notes ?? "", skill: j.skill ?? NOT_SURE, postcode: j.postcode, metres: String(j.metres ?? ""), timing: j.timing });
    return { ok: true, href: `/j/${PRACTICE_TAKEN}?${q}` };
  }
  const admin = createAdminClient();
  const me = admin && (await currentWorker(admin));
  if (!admin || !me) return { ok: false, error: "Add yourself first." };
  const taken = await takeBoardJob(admin, String(reference), me);
  if (!taken.ok) return { ok: false, error: WHY[taken.why] };
  revalidatePath("/jobs");
  return { ok: true, href: `/j/${taken.token}` };
}
