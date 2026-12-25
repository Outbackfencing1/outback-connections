// lib/published-contact-check.ts
// Opens a listed business's own website and looks for the number we hold. Runs
// by itself from /api/cron/check-listed-sites. It reads robots.txt first and
// keeps to it, then the home page and at most three contact pages, one at a
// time with a pause between, and says who we are. It never leaves their site.
import "server-only";
import { lookup } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import { contactLinks, couldBeTheirOwnSite, hostOf, phoneOnPage, plainPhone } from "@/lib/published-contact";
import { NO_RULES, parseRobots, type Robots } from "@/lib/robots-txt";

const AGENT = "OutbackConnections contact check (https://www.outbackconnections.com.au/about)";
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 1_500_000;
const PAUSE_MS = 1_500;
/** A site that wants longer than this between pages gets its home page read and no more. */
const LONGEST_DELAY_S = 5;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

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

/**
 * Looks a name up once and connects to exactly that answer, so a website can't
 * give a public address to the check and a private one to the connection.
 */
export const publicLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "", 0);
    if (!found.length || !found.every((a) => isPublicAddress(a.address))) return done(new Error("not a public address"), "", 0);
    if (options.all) (done as unknown as (e: null, a: typeof found) => void)(null, found);
    else done(null, found[0].address, found[0].family);
  });
};

function open(u: URL): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const send = u.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send(
      u,
      {
        lookup: publicLookup,
        // A fresh connection each time: a kept one would skip the lookup above.
        agent: false,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "user-agent": AGENT, accept: "text/html, text/plain", "accept-encoding": "gzip, br" },
      },
      resolve
    );
    req.on("error", reject);
    req.end();
  });
}

function unpacked(res: IncomingMessage): Readable | null {
  const how = res.headers["content-encoding"] ?? "identity";
  if (how === "identity") return res;
  if (how !== "gzip" && how !== "br") return null;
  const out = how === "gzip" ? createGunzip() : createBrotliDecompress();
  res.on("error", (e) => out.destroy(e));
  return res.pipe(out);
}

type Page = { status: number; type: string; text: string; url: string };

/** One page, following redirects only while they stay on the same site. */
async function readPage(start: string, robots: Robots = NO_RULES): Promise<Page | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    // A bare IP address never goes through the lookup, so it's refused here.
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(u.protocol) || (u.port && !["80", "443"].includes(u.port)) || isIP(host) || !host.includes(".")) return null;
    if (hostOf(url) !== hostOf(start)) return { status: 0, type: "", text: "", url };
    if (!robots.allows(u.pathname + u.search)) return { status: 0, type: "", text: "", url };
    const res = await open(u);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url).href;
      continue;
    }
    const type = res.headers["content-type"] ?? "";
    const body = status === 200 && /html|text\/plain/.test(type) ? unpacked(res) : null;
    if (!body) {
      res.destroy();
      return { status, type, text: "", url };
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of body as AsyncIterable<Buffer>) {
      size += c.length;
      if (size > MAX_BYTES) break;
      chunks.push(c);
    }
    res.destroy();
    return { status, type, text: Buffer.concat(chunks).toString("utf8"), url };
  }
  return null;
}

/** Their robots.txt. Null when the site is having trouble, so we leave it for another day. */
async function robotsFor(site: string): Promise<Robots | null> {
  const page = await readPage(new URL("/robots.txt", site).href);
  if (!page || page.status >= 500 || page.status === 429) return null;
  return page.status === 200 && page.type.includes("text/plain") ? parseRobots(page.text) : NO_RULES;
}

export async function checkTheirSite(site: string, phone: string): Promise<SiteCheck> {
  if (!couldBeTheirOwnSite(site) || !plainPhone(phone)) return { result: "not_their_site", page_url: null };
  try {
    const robots = await robotsFor(site);
    if (!robots) return { result: "no_answer", page_url: null };
    const wait = Math.max(PAUSE_MS, robots.delaySeconds * 1000);
    await pause(Math.min(wait, LONGEST_DELAY_S * 1000));
    const home = await readPage(site, robots);
    if (!home) return { result: "no_answer", page_url: null };
    // A lapsed address can send people somewhere else entirely.
    if (hostOf(home.url) !== hostOf(site)) return { result: "not_their_site", page_url: null };
    // They asked not to be read: that's their answer, and we don't come back.
    if (!robots.allows(pathOf(home.url))) return { result: "not_found", page_url: null };
    // Turned away or no such page: don't keep knocking.
    if (home.status >= 400 && home.status < 500 && home.status !== 429) return { result: "not_found", page_url: null };
    if (home.status !== 200 || !home.type.includes("html")) return { result: "no_answer", page_url: null };
    if (phoneOnPage(home.text, phone)) return { result: "on_their_site", page_url: home.url };
    if (robots.delaySeconds > LONGEST_DELAY_S) return { result: "not_found", page_url: null };
    for (const link of contactLinks(home.text, home.url)) {
      if (!robots.allows(pathOf(link))) continue;
      await pause(wait);
      const page = await readPage(link, robots).catch(() => null);
      if (page && hostOf(page.url) === hostOf(site) && phoneOnPage(page.text, phone)) return { result: "on_their_site", page_url: page.url };
    }
    return { result: "not_found", page_url: null };
  } catch {
    return { result: "no_answer", page_url: null };
  }
}

function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search;
}
