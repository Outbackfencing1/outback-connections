// /s/<token> — the "stop these texts" link in every job text to a fencer.
// Opening it only asks; the button does it. Phones and message apps open links
// to make previews, and that must not stop anyone's work.
import type { NextRequest } from "next/server";
import { actionPageResponse } from "@/lib/action-page";
import { isPracticeMode, PRACTICE_TOKEN } from "@/lib/practice-mode";
import { isShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

const notFound = () =>
  actionPageResponse(
    {
      heading: "That link isn't right",
      message: "Check the link in the text, or email help@outbackconnections.com.au and we'll stop the texts for you.",
      tone: "error",
    },
    404
  );

export async function GET(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const { token } = await params;
  const practice = isPracticeMode() && token === PRACTICE_TOKEN;
  if (!practice) {
    const admin = isShortToken(token) ? createAdminClient() : null;
    if (!admin) return notFound();
    const { data } = await admin.from("fencer_private").select("listing_id").eq("stop_token", token).maybeSingle();
    if (!data) return notFound();
  }
  return actionPageResponse(
    {
      heading: "Stop job texts?",
      message: "We won't text you fencing jobs any more. Your page stays up and farmers can still ring you.",
      tone: "neutral",
      form: { action: `/s/${token}`, token, button: "Yes, stop the texts" },
    },
    200
  );
}

export async function POST(_req: NextRequest, { params }: Ctx): Promise<Response> {
  const { token } = await params;
  if (!(isPracticeMode() && token === PRACTICE_TOKEN)) {
    const admin = isShortToken(token) ? createAdminClient() : null;
    if (!admin) return notFound();
    const { data, error } = await admin
      .from("fencer_private")
      .update({ text_stopped_at: new Date().toISOString() })
      .eq("stop_token", token)
      .select("listing_id");
    if (error) {
      console.error("[stop-texts] failed:", error.message);
      return actionPageResponse(
        {
          heading: "That didn't work",
          message: "Try again, or email help@outbackconnections.com.au and we'll stop the texts for you.",
          tone: "error",
          form: { action: `/s/${token}`, token, button: "Try again" },
        },
        500
      );
    }
    if (!data?.length) return notFound();
  }
  return actionPageResponse(
    { heading: "Done", message: "No more job texts. If you change your mind, give us a ring.", tone: "ok" },
    200
  );
}
