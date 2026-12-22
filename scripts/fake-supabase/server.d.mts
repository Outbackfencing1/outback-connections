// Types for the bits of server.mjs the browser checks use.
import type { Server } from "node:http";

export function sessionCookie(name: "member" | "staff" | "admin", supabaseUrl: string): { name: string; value: string };
export function start(port: number): Promise<Server>;
export const SERVICE_KEY: string;
export const PRIVATE: { phone: string; email: string };
export const UNCLAIMED_BIZ: string;
export const UNCLAIMED_BIZ_AFTER: string;
export const FAR_DOWN: string;
export const OWNED_USER: string;
export const CLAIM: { forgedEmail: string; forgedReason: string; realEmail: string; phoneOnFile: string };
