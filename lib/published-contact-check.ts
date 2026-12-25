// lib/published-contact-check.ts
// Opens a listed business's own website and looks for the number we hold. Staff
// start it, ten sites at a time. It reads the home page and at most three
// contact pages, and says who we are.
import "server-only";
import { lookup } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip } from "node:zlib";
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
        headers: { "user-agent": AGENT, accept: "text/html", "accept-encoding": "gzip, br" },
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

async function readPage(start: string): Promise<{ html: string; url: string } | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    // A bare IP address never goes through the lookup, so it's refused here.
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(u.protocol) || (u.port && !["80", "443"].includes(u.port)) || isIP(host) || !host.includes(".")) return null;
    const res = await open(u);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url).href;
      continue;
    }
    const body = status === 200 && (res.headers["content-type"] ?? "").includes("html") ? unpacked(res) : null;
    if (!body) {
      res.destroy();
      return null;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of body as AsyncIterable<Buffer>) {
      size += c.length;
      if (size > MAX_BYTES) break;
      chunks.push(c);
    }
    res.destroy();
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
