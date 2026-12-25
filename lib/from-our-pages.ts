// lib/from-our-pages.ts
// Only our own pages post to /api/visit and /api/ad-click. Browsers that
// predate Sec-Fetch-Site (old iPhones) may send neither header and are let
// through.
import type { NextRequest } from "next/server";

export function fromOurPages(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.nextUrl.host;
  } catch {
    return false;
  }
}
