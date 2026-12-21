// /api/cron/fencing-job-followups — "Did your job get done?"
// One text per matched job, two weeks after the match (up to 45 days, so a
// missed run catches up). Asks for metres and cost; answers land on /j/<token>
// and show on the dashboard. `?dry=1` counts what's due and sends nothing.
//
// While texts are off this does nothing and marks nothing as asked, so nobody
// is skipped when they come on. In test mode only test numbers are asked.
//
// It also picks up jobs stuck halfway (code entered, then our server died
// before matching) and hands them to our team.
import { NextResponse, type NextRequest } from "next/server";
import { authoriseCron } from "@/lib/cron-auth";
import { isMissingTable } from "@/lib/fencer-store";
import { alertTeam } from "@/lib/fencing-job-match";
import { sendText } from "@/lib/sms";
import { followupText, smsMode } from "@/lib/sms-policy";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const DAY = 86_400_000;
const ASK_AFTER_DAYS = 14;
const GIVE_UP_DAYS = 45;
const BATCH = 40;

export async function GET(req: NextRequest) {
  if (!authoriseCron(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const mode = smsMode();
  if (mode === "off" && !dry) return NextResponse.json({ ok: true, texts: "off", asked: 0 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_unavailable" }, { status: 500 });

  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  const { data: due, error } = await admin
    .from("fencing_jobs")
    .select("id, reference, mobile, followup_token, matched_at")
    .eq("status", "matched")
    .is("followup_sent_at", null)
    .is("outcome", null)
    .not("mobile", "is", null)
    .gte("matched_at", ago(GIVE_UP_DAYS))
    .lte("matched_at", ago(ASK_AFTER_DAYS))
    .order("matched_at", { ascending: true })
    .limit(BATCH);
  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ ok: true, ready: false, asked: 0 });
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (dry) return NextResponse.json({ ok: true, dry: true, texts: mode, due: due.length, refs: due.map((j) => j.reference) });

  let asked = 0;
  for (const job of due) {
    // Claim it first: two runs at once must not text the farmer twice.
    const { data: mine } = await admin
      .from("fencing_jobs")
      .update({ followup_sent_at: new Date().toISOString() })
      .eq("id", job.id)
      .is("followup_sent_at", null)
      .select("id");
    if (!mine?.length) continue;
    const status = await sendText(admin, {
      kind: "followup",
      to: job.mobile as string,
      body: followupText({ reference: job.reference, url: `${BASE_URL}/j/${job.followup_token}` }),
      jobId: job.id,
    });
    if (status === "sent") asked++;
    else await admin.from("fencing_jobs").update({ followup_sent_at: null }).eq("id", job.id);
  }

  const { data: stuck } = await admin
    .from("fencing_jobs")
    .update({ status: "needs_help" })
    .eq("status", "verified")
    .lt("verified_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .select("id, reference, skill, details, postcode, mobile");
  for (const job of stuck ?? []) {
    await alertTeam(admin, job, "The matching didn't finish, so nobody was texted.");
  }

  return NextResponse.json({ ok: true, texts: mode, due: due.length, asked, stuck: stuck?.length ?? 0 });
}
