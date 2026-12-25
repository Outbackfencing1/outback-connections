// lib/worker-link.ts
// Someone's private link (/c/<token>): the one key to their calendar and their
// details. Remembered on their own phone, so the jobs board knows them without an
// account. Whoever holds the link can change that page and nothing else.
import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listingHref } from "@/lib/format";
import type { ConfirmedFencer } from "@/lib/fencers";
import type { WaitingDetails } from "@/lib/fencing-job-list";
import { isShortToken } from "@/lib/short-token";
import { createClient } from "@/lib/supabase/server";
import { calendarToken } from "@/lib/work-calendar-store";

const COOKIE = "oc_me";

export type Worker = {
  token: string;
  listing_id: string;
  title: string;
  slug: string;
  href: string;
  postcode: string;
  /** Up on the site. False while we're having a look at a new one. */
  live: boolean;
  /** They can take jobs from the board: we know somebody real is behind it. */
  trusted: boolean;
  /** Not looked at yet: what they told us. */
  waiting: WaitingDetails | null;
  details: Pick<ConfirmedFencer, "skills" | "work_types" | "travel_km" | "about" | "public_phone" | "phone_checked_on" | "photo_urls"> | null;
};

type Listing = { title: string; slug: string; kind: string; postcode: string; status: string; user_id: string | null; data_source: string | null };

export async function workerByToken(admin: SupabaseClient, token: string | null | undefined): Promise<Worker | null> {
  if (!isShortToken(token ?? "")) return null;
  const { data: link } = await admin
    .from("work_calendar_links")
    .select("listing_id, listing:listings(title, slug, kind, postcode, status, user_id, data_source)")
    .eq("token", token)
    .maybeSingle();
  const l = (Array.isArray(link?.listing) ? link?.listing[0] : link?.listing) as Listing | undefined;
  if (!link || !l) return null;
  const selfAdded = l.data_source === "manual" && !l.user_id;
  if (l.status !== "active" && !(selfAdded && l.status === "pending_review")) return null;
  const [{ data: priv }, { data: details }] = await Promise.all([
    admin.from("fencer_private").select("waiting").eq("listing_id", link.listing_id).maybeSingle(),
    admin
      .from("confirmed_fencers")
      .select("skills, work_types, travel_km, about, public_phone, phone_checked_on, photo_urls")
      .eq("listing_id", link.listing_id)
      .maybeSingle(),
  ]);
  // A page nobody runs yet: no link opens it.
  if (!l.user_id && !selfAdded && !details) return null;
  const live = l.status === "active";
  return {
    token: token!,
    listing_id: link.listing_id,
    title: l.title,
    slug: l.slug,
    href: listingHref(l.kind, l.slug),
    postcode: l.postcode,
    live,
    trusted: live && (!!details || !!l.user_id),
    waiting: (priv?.waiting as WaitingDetails | null) ?? null,
    details: (details as Worker["details"]) ?? null,
  };
}

export async function myWorkerToken(): Promise<string | null> {
  const v = (await cookies()).get(COOKIE)?.value ?? "";
  return isShortToken(v) ? v : null;
}

/** Only from a server action: pages can't set cookies. */
export async function rememberWorker(token: string): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 86_400,
  });
}

/**
 * Whoever is looking: by the link remembered on this phone, or the page an
 * account runs. Null when we don't know them.
 */
export async function currentWorker(admin: SupabaseClient): Promise<Worker | null> {
  const remembered = await workerByToken(admin, await myWorkerToken());
  if (remembered) return remembered;
  const { data } = await createClient().auth.getUser();
  if (!data.user) return null;
  const { data: own } = await admin
    .from("listings")
    .select("id")
    .eq("user_id", data.user.id)
    .in("kind", ["service_offering", "freight"])
    .eq("status", "active")
    .limit(1);
  const token = own?.[0] ? await calendarToken(admin, own[0].id) : null;
  return token ? workerByToken(admin, token) : null;
}
