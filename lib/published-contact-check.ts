// lib/published-contact-check.ts
// Opens a listed business's own website and looks for the number we hold. Staff
// start it, ten sites at a time. It reads the home page and at most three
// contact pages, and says who we are.
import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { contactLinks, couldBeTheirOwnSite, hostOf, phoneOnPage, plainPhone } from "@/lib/published-contact";

const AGENT = "OutbackConnections contact check (https://www.outbackconnections.com.au/about)";
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 1_500_000;

export type SiteCheck =
  | { result: "on_their_site"; page_url: string }
  | { result: "not_found" | "no_answer" | "not_their_site"; page_url: null };

/** Never let an address on file point our server at a private network. */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19))
    );
  }
  // Global unicast only, and not an IPv4 address in disguise.
  return isIP(ip) === 6 && /^[23]/.test(ip) && !/^2002:/i.test(ip) && !/^64:ff9b:/i.test(ip);
}

async function safeHost(host: string): Promise<boolean> {
  if (isIP(host) || !host.includes(".")) return false;
  try {
    const all = await lookup(host, { all: true });
    return all.length > 0 && all.every((a) => isPublicAddress(a.address));
  } catch {
    return false;
  }
}

async function readPage(start: string): Promise<{ html: string; url: string } | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || (u.port && !["80", "443"].includes(u.port)) || !(await safeHost(u.hostname))) return null;
    const res = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": AGENT, accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      await res.body?.cancel();
      url = new URL(next, url).href;
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html") || !res.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += c.length;
      if (size > MAX_BYTES) break;
      chunks.push(c);
    }
    return { html: Buffer.concat(chunks).toString("utf8"), url };
  }
  return null;
}

export async function checkTheirSite(site: string, phone: string): Promise<SiteCheck> {
  if (!couldBeTheirOwnSite(site) || !plainPhone(phone)) return { result: "not_their_site", page_url: null };
  try {
    const home = await readPage(site);
    if (!home) return { result: "no_answer", page_url: null };
    // A lapsed address can send people somewhere else entirely.
    if (hostOf(home.url) !== hostOf(site)) return { result: "not_their_site", page_url: null };
    if (phoneOnPage(home.html, phone)) return { result: "on_their_site", page_url: home.url };
    for (const link of contactLinks(home.html, home.url)) {
      const page = await readPage(link).catch(() => null);
      if (page && hostOf(page.url) === hostOf(site) && phoneOnPage(page.html, phone)) return { result: "on_their_site", page_url: page.url };
    }
    return { result: "not_found", page_url: null };
  } catch {
    return { result: "no_answer", page_url: null };
  }
}
