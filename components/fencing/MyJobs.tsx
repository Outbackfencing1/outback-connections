// components/fencing/MyJobs.tsx — server component.
import Link from "next/link";
import { jobByFarmerToken } from "@/lib/fencing-job-server";
import { myJobTokens } from "@/lib/job-cookie";
import { capital, jobWork, placeOf } from "@/lib/job-messages";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";

/** Jobs posted from this phone, so a farmer can get back to one. */
export default async function MyJobs() {
  const tokens = isPracticeMode() ? [] : await myJobTokens();
  const admin = tokens.length > 0 ? createAdminClient() : null;
  if (!admin) return null;
  const jobs = (await Promise.all(tokens.map((t) => jobByFarmerToken(admin, t)))).filter((j) => j !== null);
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="my-jobs" className="mt-5 rounded-2xl border border-green-200 bg-green-50 p-4">
      <h2 id="my-jobs" className="text-lg font-bold text-neutral-900">
        Jobs you&apos;ve posted
      </h2>
      <ul className="mt-1 divide-y divide-green-200">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/j/${j.farmer_token}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-base">
              <span>
                {capital(jobWork(j))}, {placeOf(j.postcode)}
              </span>
              <span className="shrink-0 font-semibold text-green-800 underline">{j.outcome === "done" ? "Done ✓" : "How did it go?"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
