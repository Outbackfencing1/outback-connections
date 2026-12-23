"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DARYL_NEXT_STEP, darylOutreachUpdate } from "@/lib/daryl-queue";
import {
  mergeDurableOutreachMeta,
  parseSalesMetaFromNote,
  type DarylHandoffState,
  type OutreachStatus,
} from "@/lib/outreach-statuses";

const InputSchema = z.object({
  businessId: z.string().uuid(),
  // The state the page showed. Stops a stale tab overwriting a newer change.
  fromHandoff: z.enum(["handed_to_daryl", "quoted_by_sales", "order_placed", "paid"]),
  note: z.string().trim().max(2000).optional(),
});

export type AdvanceResult = { ok: true; message: string } | { ok: false; message: string };

/** Moves one handed-off row to its next step. Staff and admins only. */
export async function advanceDarylHandoff(
  input: z.input<typeof InputSchema>
): Promise<AdvanceResult> {
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the update and try again." };
  const { businessId, fromHandoff, note } = parsed.data;

  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, message: "Sign in again." };
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!(profile?.is_admin || profile?.is_staff)) {
    return { ok: false, message: "Staff and admins only." };
  }

  const { data: row, error } = await supabase
    .from("admin_contractor_outreach")
    .select("business_name, outreach_status, latest_note")
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) return { ok: false, message: `Couldn't load the row: ${error.message}` };
  if (!row) return { ok: false, message: "That business isn't in the outreach workspace." };

  const current = parseSalesMetaFromNote(row.latest_note, row.outreach_status as OutreachStatus | null);
  if (current.darylHandoff !== fromHandoff) {
    return {
      ok: false,
      message: "This row changed since you opened the page. Refresh and check it.",
    };
  }
  // The view reports every claimed business as "joined", so check the stored status too.
  const { data: stored, error: storedError } = await supabase
    .from("business_outreach")
    .select("outreach_status")
    .eq("business_id", businessId)
    .maybeSingle();
  if (storedError) return { ok: false, message: `Couldn't load the row: ${storedError.message}` };
  if (
    current.consent === "do_not_contact" ||
    row.outreach_status === "do_not_contact" ||
    stored?.outreach_status === "do_not_contact"
  ) {
    return { ok: false, message: "This business is marked do not contact." };
  }

  const step = DARYL_NEXT_STEP[fromHandoff];
  if (!step) return { ok: false, message: "Nothing further to do for this row." };

  const nextHandoff: DarylHandoffState = step.to;
  const quoted = nextHandoff === "quoted_by_sales";
  const { action, status, followUpAt } = darylOutreachUpdate(
    nextHandoff,
    row.outreach_status as OutreachStatus | null,
    Date.now()
  );

  const structuredNote = mergeDurableOutreachMeta(
    row.latest_note,
    {
      stage: step.stage ?? undefined,
      darylHandoff: nextHandoff,
      nextAction: quoted ? "Chase the quote" : null,
      note: note || `Daryl: ${step.label.toLowerCase()}.`,
    },
    status
  );

  // The RPC checks auth.uid() and admin/staff itself, so use the signed-in client.
  const { error: rpcError } = await supabase.rpc("record_contractor_outreach", {
    p_business_id: businessId,
    p_action: action,
    p_status: status,
    p_contact_method: null,
    p_note: structuredNote,
    p_next_follow_up_at: followUpAt,
    p_assigned_to: "Daryl",
  });
  if (rpcError) {
    console.error("[daryl-queue] advance failed:", rpcError.message);
    return { ok: false, message: `Couldn't save: ${rpcError.message}` };
  }

  revalidatePath("/dashboard/admin/daryl");
  revalidatePath("/dashboard/admin/contractor-outreach");
  revalidatePath("/dashboard/admin/hub-queue");
  return { ok: true, message: `${row.business_name}: ${step.label.replace("Mark ", "").toLowerCase()}.` };
}
