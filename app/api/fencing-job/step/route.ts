// Counts two steps of the fencing job flow: a farmer started the form, and a
// farmer tapped a Text or Call button. The other steps are counted from the jobs
// themselves. We can't see whether a text was actually sent.
import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/analytics";
import { jobByFarmerToken } from "@/lib/fencing-job-server";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  if (isPracticeMode()) return done;
  const body = (await request.json().catch(() => null)) as { step?: string; token?: string; rank?: number } | null;
  if (body?.step === "started") {
    await logEvent({ eventType: "fencing_job_started", entityType: "fencing_job", vertical: "service" });
    return done;
  }
  if ((body?.step !== "texted" && body?.step !== "called") || ![1, 2, 3].includes(Number(body.rank))) return done;
  const admin = createAdminClient();
  const job = admin && (await jobByFarmerToken(admin, String(body.token ?? "")));
  if (!admin || !job) return done;
  const column = body.step === "called" ? "call_tapped_at" : "text_tapped_at";
  const { error } = await admin
    .from("fencing_job_matches")
    .update({ [column]: new Date().toISOString() })
    .eq("job_id", job.id)
    .eq("rank", Number(body.rank))
    .is(column, null);
  if (error) console.error("[fencing-job] text tap not counted:", error.message);
  return done;
}
