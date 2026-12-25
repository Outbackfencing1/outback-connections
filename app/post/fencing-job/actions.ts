"use server";

// A farmer posts a fencing job: what, where, how many metres, when. No account
// and no phone number. We save it, pick the best three, and hand back a private
// page where they text the fencers from their own phone.
//
// Each post shows three fencers' mobiles, so this is also what someone would
// abuse to collect numbers: honeypot, 5 posts an hour and 10 a day per
// connection, lockdown respected.
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkJobPost, NOT_SURE } from "@/lib/fencing-job-intake";
import { askedFencer, createJob } from "@/lib/fencing-job-server";
import { rememberJob } from "@/lib/job-cookie";
import { getLockdownState } from "@/lib/lockdown";
import { isPracticeMode, PRACTICE_FARMER } from "@/lib/practice-mode";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { newShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";

export type PostResult = { ok: true; href: string } | { ok: false; errors: Record<string, string> };

const HELP = "help@outbackconnections.com.au";
const TROUBLE = `Something went wrong at our end. Try again, or email ${HELP}.`;
const PER_HOUR = 5;
const PER_DAY = 10;

const no = (message: string): PostResult => ({ ok: false, errors: { _: message } });

async function postsFrom(admin: SupabaseClient, ip: string, hours: number) {
  const { count, error } = await admin
    .from("fencing_jobs")
    .select("id", { count: "exact", head: true })
    .eq("poster_ip", ip)
    .gte("created_at", new Date(Date.now() - hours * 3_600_000).toISOString());
  return error ? 0 : count ?? 0;
}

export async function postJob(formData: FormData): Promise<PostResult> {
  const checked = checkJobPost({
    skill: formData.get("skill"),
    postcode: formData.get("postcode"),
    metres: formData.get("metres"),
    timing: formData.get("timing"),
    website: formData.get("website"),
  });
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const v = checked.value;
  const wanted = await askedFencer(formData.get("for"));

  if (isPracticeMode()) {
    const q = new URLSearchParams({ skill: v.skill ?? NOT_SURE, postcode: v.postcode, metres: String(v.metres ?? ""), timing: v.timing, ...(wanted ? { for: wanted.slug } : {}) });
    return { ok: true, href: `/j/${PRACTICE_FARMER}?${q}` };
  }
  // Bots fill the hidden field. Pretend it worked; write nothing.
  if (checked.honeypot) return { ok: true, href: `/j/${newShortToken()}` };
  if ((await getLockdownState()).active) return no("New posts are paused for now. Try again later.");
  const admin = createAdminClient();
  if (!admin) return no(TROUBLE);

  const h = await headers();
  const ip = clientIpFromHeaders(h);
  if (ip) {
    const [hour, day] = await Promise.all([postsFrom(admin, ip, 1), postsFrom(admin, ip, 24)]);
    if (hour >= PER_HOUR || day >= PER_DAY) return no(`That's a lot of jobs in a short time. Try again later, or email ${HELP}.`);
  }
  const token = await createJob(admin, v, { ip, userAgent: h.get("user-agent") }, wanted?.id ?? null);
  if (!token) return no(TROUBLE);
  await rememberJob(token);
  return { ok: true, href: `/j/${token}` };
}
