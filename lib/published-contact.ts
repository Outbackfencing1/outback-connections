// lib/published-contact.ts
// Is the number we hold for a business on the business's OWN website? Only then
// may it ever go on their public page. Pure helpers; the fetching is in
// lib/published-contact-check.ts.

/** Sites that list other people's businesses: a number there isn't theirs to us. */
const OTHER_PEOPLES_SITES = [
  "facebook.com", "instagram.com", "linkedin.com", "google.com", "google.com.au", "goo.gl",
  "truelocal.com.au", "yellowpages.com.au", "whitepages.com.au", "localsearch.com.au", "whereis.com",
  "hipages.com.au", "oneflare.com.au", "serviceseeking.com.au", "gumtree.com.au", "startlocal.com.au",
  "concreteposts.com.au", "rotechrural.com.au", "leisurepools.com.au", "visitkangaroovalley.com.au",
];

export function hostOf(url: string | null | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** False for directories, dealers, councils and social pages. */
export function couldBeTheirOwnSite(url: string | null | undefined): boolean {
  const host = hostOf(url);
  if (!host || /(^|\.)gov\.au$/.test(host)) return false;
  return !OTHER_PEOPLES_SITES.some((s) => host === s || host.endsWith(`.${s}`));
}

/** "+61 (0)4 91-570-006" and "0491 570 006" → "0491570006". Null if it isn't a number. */
export function plainPhone(raw: string | null | undefined): string | null {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.startsWith("0061")) d = d.slice(2);
  if (d.startsWith("61") && d.length >= 11) d = `0${d.slice(2).replace(/^0/, "")}`;
  return /^(0[23478]\d{8}|1[38]00\d{6}|13\d{4})$/.test(d) ? d : null;
}

/** "0491 570 006", "02 6362 5566", "1300 545 767". */
export function showPhone(plain: string): string {
  if (/^04/.test(plain)) return `${plain.slice(0, 4)} ${plain.slice(4, 7)} ${plain.slice(7)}`;
  if (/^0/.test(plain)) return `${plain.slice(0, 2)} ${plain.slice(2, 6)} ${plain.slice(6)}`;
  if (plain.length === 10) return `${plain.slice(0, 4)} ${plain.slice(4, 7)} ${plain.slice(7)}`;
  return `${plain.slice(0, 2)} ${plain.slice(2, 4)} ${plain.slice(4)}`;
}

/** The words on a page and its tel: links, without scripts, styles or comments. */
function readable(html: string): { text: string; links: string[] } {
  const body = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const links = [...body.matchAll(/href\s*=\s*["']\s*tel:([^"']+)["']/gi)].map((m) => decodeURIComponentSafe(m[1]));
  const text = body
    // A number is often split over spans: join those, but keep blocks apart.
    .replace(/<\/?(span|b|strong|em|i|a|font|u)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " | ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&#8209;|&ndash;|&#8211;/gi, "-");
  return { text, links };
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** An Australian number, however it's spaced, that isn't part of a longer one. */
const PHONE =
  /(?<!\d)(?:(?:(?:\+|00)?61[ ().-]{0,3}(?:0[ ).-]{0,2})?|\(?0)[23478](?:[ ().\-\u00a0\u2011\u2013]{0,3}\d){8}|1[38]00(?:[ \-\u00a0]?\d){6}|13(?:[ \-\u00a0]?\d){4})(?!\d)/g;

/** Is exactly this number on the page? */
export function phoneOnPage(html: string, phone: string): boolean {
  const want = plainPhone(phone);
  if (!want) return false;
  const { text, links } = readable(html);
  if (links.some((l) => plainPhone(l) === want)) return true;
  return (text.match(PHONE) ?? []).some((r) => plainPhone(r) === want);
}

/** Up to three pages on the same site likely to have the number. */
export function contactLinks(html: string, pageUrl: string): string[] {
  const host = hostOf(pageUrl);
  const found = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)/gi)) {
    let u: URL;
    try {
      u = new URL(m[1].replace(/&amp;/g, "&"), pageUrl);
    } catch {
      continue;
    }
    if (hostOf(u.href) === host && /contact|about|get-in-touch|locations?/i.test(u.pathname) && !/\.(css|js|png|jpe?g|svg|pdf|webp)$/i.test(u.pathname)) {
      found.add(`${u.origin}${u.pathname}`);
    }
  }
  return [...found].sort((a, b) => Number(/contact/i.test(b)) - Number(/contact/i.test(a))).slice(0, 3);
}
