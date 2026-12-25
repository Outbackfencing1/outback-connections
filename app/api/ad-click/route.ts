// /api/ad-click — the answer to components/AdOk.tsx. Sets the oc_ad cookie to
// the ad's click ID, or to "no" so we don't ask again. Set here and not in the
// browser because Safari drops cookies set by a script after a day or a week.
import { NextResponse, type NextRequest } from "next/server";
import { AD_COOKIE, AD_COOKIE_DAYS, adClickFrom, adCookieValue } from "@/lib/ad-click";
import { fromOurPages } from "@/lib/from-our-pages";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!fromOurPages(req)) return new NextResponse(null, { status: 403 });
  const body = new URLSearchParams((await req.text()).slice(0, 1000));
  const click = adClickFrom(body);
  if (!click && body.get("answer") !== "no") return new NextResponse(null, { status: 400 });

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(AD_COOKIE, adCookieValue(click, new Date()), {
    // Read by AdOk.tsx, so not httpOnly. A click ID opens nothing.
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AD_COOKIE_DAYS * 86_400,
  });
  return res;
}
