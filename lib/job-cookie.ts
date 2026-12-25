// lib/job-cookie.ts
// Remembers, on the farmer's own phone, which jobs they posted. That's how the
// link inside their text opens their page for them and the fencer's page for the
// fencer, and how they get back to a job without an account. Holds only the
// private job links; the page's own scripts can't read it.
import "server-only";
import { cookies } from "next/headers";
import { isShortToken } from "@/lib/short-token";

const NAME = "oc_jobs";
const KEEP = 5;
const DAYS = 365;

export async function myJobTokens(): Promise<string[]> {
  const raw = (await cookies()).get(NAME)?.value ?? "";
  return raw.split(".").filter(isShortToken).slice(0, KEEP);
}

/** Only from a server action: pages can't set cookies. */
export async function rememberJob(token: string): Promise<void> {
  const tokens = [token, ...(await myJobTokens()).filter((t) => t !== token)].slice(0, KEEP);
  (await cookies()).set(NAME, tokens.join("."), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAYS * 86_400,
  });
}
