"use server";

// Phone numbers on listed businesses' own websites: look, show, hide. And what
// businesses asked us to fix or take down.
import { revalidatePath } from "next/cache";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkTheirSite } from "@/lib/published-contact-check";
import { candidates, due } from "@/lib/published-contact-store";

const PAGE = "/dashboard/admin/listed-numbers";
const AT_ONCE = 10;
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

async function gate(adminOnly = false) {
  const access = await getStaffAccess();
  if (!access.ok || (adminOnly && !access.isAdmin)) return null;
  const admin = createAdminClient();
  return admin && { admin, userId: access.userId };
}

/** Opens the next ten websites and notes whether the number is there. Shows nothing. */
export async function checkNextSites(): Promise<void> {
  const g = await gate();
  if (!g) return;
  const list = await candidates(g.admin);
  if (!list) return;
  const next = list.rows.filter(due).slice(0, AT_ONCE);
  await Promise.all(
    next.map(async (r) => {
      const found = await checkTheirSite(r.site, r.phone);
      const { error } = await g.admin.from("published_contacts").upsert(
        {
          business_id: r.business_id,
          result: found.result,
          phone: found.result === "on_their_site" ? r.phone : null,
          page_url: found.page_url,
          checked_at: new Date().toISOString(),
        },
        { onConflict: "business_id" }
      );
      if (error) console.error("[numbers] check not saved:", error.message);
    })
  );
  revalidatePath(PAGE);
}

/** Admin only: put every matched number on its page. */
export async function showMatched(): Promise<void> {
  const g = await gate(true);
  const list = g && (await candidates(g.admin));
  if (!g || !list) return;
  // Only businesses that are still listed, unclaimed and holding the same number.
  const ids = list.rows
    .filter((r) => r.checked?.result === "on_their_site" && !r.checked.removed_at && !r.checked.shown && r.checked.phone === r.phone)
    .map((r) => r.business_id);
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await g.admin.from("published_contacts").update({ shown: true }).in("business_id", ids.slice(i, i + 100)).is("removed_at", null);
    if (error) console.error("[numbers] not shown:", error.message);
  }
  revalidatePath(PAGE);
  revalidatePath("/services/listing/[slug]", "page");
}

/** Take one number off for good. */
export async function hideNumber(fd: FormData): Promise<void> {
  const g = await gate();
  const id = fd.get("business_id");
  if (!g || !isId(id)) return;
  const { error } = await g.admin.from("published_contacts").update({ shown: false, removed_at: new Date().toISOString() }).eq("business_id", id);
  if (error) console.error("[numbers] not hidden:", error.message);
  revalidatePath(PAGE);
  revalidatePath("/services/listing/[slug]", "page");
}

/** What we did about a request: leave it down for good, put it back, or just done. */
export async function settleRequest(fd: FormData): Promise<void> {
  const g = await gate();
  const id = fd.get("id");
  const what = fd.get("what");
  if (!g || !isId(id)) return;
  const { data: req } = await g.admin.from("listing_fix_requests").select("kind, undo, listing:listings(business_id, user_id)").eq("id", id).is("settled_at", null).maybeSingle();
  if (!req) return;
  if (what === "put_back") {
    const { data: undone, error } = await g.admin.rpc("undo_fix_request", { p_id: id });
    if (error || undone !== true) return console.error("[fix] not put back:", error?.message ?? id);
    return revalidatePath(PAGE);
  }
  const l = [req.listing].flat()[0] as { business_id: string | null; user_id: string | null } | undefined;
  if (req.kind === "take_down" && what === "leave_down" && l && !l.user_id) {
    // The import skips a business marked this way, so it never comes back.
    if (l.business_id) {
      const { error } = await g.admin
        .from("business_outreach")
        .upsert({ business_id: l.business_id, outreach_status: "do_not_contact", next_follow_up_at: null, updated_by: g.userId }, { onConflict: "business_id" });
      if (error) return console.error("[fix] not marked:", error.message);
    }
    const pages = ((req.undo as { listings?: { id: string }[] } | null)?.listings ?? []).map((p) => p.id);
    const { error } = await g.admin.from("listings").update({ status: "deleted_by_admin" }).in("id", pages).eq("status", "pending_review").is("user_id", null);
    if (error) return console.error("[fix] not taken down:", error.message);
  } else if (what !== "done" || req.kind === "take_down") return;
  await g.admin.from("listing_fix_requests").update({ settled_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(PAGE);
}
