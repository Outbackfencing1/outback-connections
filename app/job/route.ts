// app/job/route.ts
// QR short link on order inserts: outbackconnections.com.au/job
// -> the no-login fencing job form, tagged for attribution (lib/short-links.ts).
import { NextResponse, type NextRequest } from "next/server";
import { shortLinkTarget } from "@/lib/short-links";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return NextResponse.redirect(new URL(shortLinkTarget("job", req.nextUrl.searchParams), req.url), 307);
}
