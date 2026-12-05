// /alerts/stop?t=<signed token>
// The "stop these alerts" link at the foot of every search-alert email
// (lib/posting.ts notifyMatchingSearchAlerts). The link (GET) shows a confirm
// button; the alert is switched off on POST, so a mail scanner that
// prefetches links can't turn anyone's alert off. POST also answers an
// RFC 8058 one-click request (List-Unsubscribe-Post) sent to this URL.
// Token: lib/signed-tokens.ts, purpose "alert_off", subject = search_alerts.id.
import { type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyToken, type VerifyResult } from "@/lib/signed-tokens";
import { actionPageResponse } from "@/lib/action-page";

export const dynamic = "force-dynamic";

function invalid(v: VerifyResult | null): Response {
  const expired = v !== null && v.ok === false && v.reason === "expired";
  return actionPageResponse(
    {
      heading: expired ? "That link has expired" : "That link isn't valid",
      message:
        "Nothing was changed. Reply to any alert email and a person will switch it off for you.",
      tone: "error",
    },
    400
  );
}

function check(token: string | null): { ok: true; alertId: string } | { ok: false; res: Response } {
  if (!token) return { ok: false, res: invalid(null) };
  const v = verifyToken(token);
  if (!v.ok || v.payload.p !== "alert_off") return { ok: false, res: invalid(v) };
  return { ok: true, alertId: v.payload.u };
}

const selfPath = (token: string) => `/alerts/stop?t=${encodeURIComponent(token)}`;

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t");
  const c = check(token);
  if (!c.ok) return c.res;
  return actionPageResponse(
    {
      heading: "Stop this alert",
      message: "Stop emailing me about new listings that match this alert?",
      tone: "neutral",
      form: { action: selfPath(token ?? ""), token: token ?? "", button: "Stop this alert" },
    },
    200
  );
}

export async function POST(request: NextRequest) {
  let token = request.nextUrl.searchParams.get("t");
  if (!token) {
    const fd = await request.formData().catch(() => null);
    const t = fd?.get("t");
    token = typeof t === "string" ? t : null;
  }
  const c = check(token);
  if (!c.ok) return c.res;

  const admin = createAdminClient();
  const { error } = admin
    ? await admin.from("search_alerts").update({ active: false }).eq("id", c.alertId)
    : { error: new Error("no admin client") };
  if (error) {
    return actionPageResponse(
      {
        heading: "We couldn't stop the alert",
        message: "Something went wrong on our side and nothing was changed. Try again in a few minutes.",
        tone: "error",
        form: { action: selfPath(token ?? ""), token: token ?? "", button: "Try again" },
      },
      500
    );
  }
  return actionPageResponse(
    {
      heading: "Alert stopped",
      message: "You won't get any more emails for this alert. You can set up a new one any time.",
      tone: "ok",
      link: { href: "/jobs", label: "Back to the job board" },
    },
    200
  );
}
