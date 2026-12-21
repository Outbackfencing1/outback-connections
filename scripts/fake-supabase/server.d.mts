// Types for the bits of server.mjs the browser checks use.
import type { Server } from "node:http";

export function sessionCookie(name: "member" | "staff" | "admin", supabaseUrl: string): { name: string; value: string };
export function start(port: number): Promise<Server>;
export const SERVICE_KEY: string;
