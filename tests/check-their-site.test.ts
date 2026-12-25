// The whole look at one website, against a small server on this machine.
import { createServer, request as realRequest, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ port: 0 }));
vi.mock("node:https", () => ({
  request: (u: URL, o: { headers: object }, cb: (r: IncomingMessage) => void) =>
    realRequest({ host: "127.0.0.1", port: at.port, path: u.pathname + u.search, headers: { ...o.headers, host: u.host } }, cb),
}));
import { checkTheirSite } from "@/lib/published-contact-check";

type Answer = { status?: number; type?: string; body?: string; to?: string };
let pages: Record<string, Answer> = {};
let asked: string[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer((req, res) => {
    const key = `${req.headers.host}${req.url}`;
    asked.push(key);
    const a = pages[key] ?? { status: 404, body: "no" };
    res.writeHead(a.status ?? 200, { "content-type": a.type ?? "text/html", ...(a.to ? { location: a.to } : {}) });
    res.end(a.body ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  at.port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise((done) => server.close(done)));
beforeEach(() => {
  pages = {};
  asked = [];
});

const look = () => checkTheirSite("https://fences.example/", "0491 570 006");
const robots = (body: string): Answer => ({ type: "text/plain", body });

it("reads robots.txt, the home page, then the contact page", async () => {
  pages = { "fences.example/": { body: `<a href="/contact">Contact</a>` }, "fences.example/contact": { body: "Ring 0491 570 006" } };
  expect(await look()).toEqual({ result: "on_their_site", page_url: "https://fences.example/contact" });
  expect(asked).toEqual(["fences.example/robots.txt", "fences.example/", "fences.example/contact"]);
}, 10_000);

it("opens nothing it's asked to stay out of", async () => {
  pages = { "fences.example/robots.txt": robots("User-agent: *\nDisallow: /"), "fences.example/": { body: "0491 570 006" } };
  expect((await look()).result).toBe("not_found");
  expect(asked).toEqual(["fences.example/robots.txt"]);
});

it("doesn't follow them off to another site", async () => {
  pages = { "fences.example/": { status: 302, to: "https://parked.example/" }, "parked.example/": { body: "0491 570 006" } };
  expect((await look()).result).toBe("not_their_site");
  expect(asked).not.toContain("parked.example/");
});

it("follows www on the same site", async () => {
  pages = { "fences.example/": { status: 301, to: "https://www.fences.example/" }, "www.fences.example/": { body: "0491 570 006" } };
  expect((await look()).result).toBe("on_their_site");
});

it("comes back another day when the site is in trouble, not when it's turned away", async () => {
  pages = { "fences.example/robots.txt": { status: 503 } };
  expect((await look()).result).toBe("no_answer");
  pages = { "fences.example/": { status: 403 } };
  expect((await look()).result).toBe("not_found");
});
