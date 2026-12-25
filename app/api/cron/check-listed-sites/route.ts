// app/api/cron/check-listed-sites/route.ts
// Hourly: is the number we hold for a listed business on its own website? Only
// notes the answer. A number shows once an admin presses the button on
// /dashboard/admin/listed-numbers. With nothing left to look at it does nothing.
import { NextResponse, type NextRequest } from "next/server";
import { authoriseCron } from "@/lib/cron-auth";
import { checkTheirSite } from "@/lib/published-contact-check";
import { checkDueSites } from "@/lib/published-contact-store";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!authoriseCron(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "admin_unavailable" }, { status: 500 });
  const done = await checkDueSites(admin, checkTheirSite, 280_000);
  if (!done) return NextResponse.json({ error: "list_unavailable" }, { status: 500 });
  console.info("[cron] check-listed-sites:", done);
  return NextResponse.json({ ok: done.failed === 0, ...done });
}
