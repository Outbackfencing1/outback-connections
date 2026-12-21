// Builds the site against the fake Supabase (LOCAL ONLY), so the finished
// build can't hold a real address or key.
import { spawn } from "node:child_process";
import { start } from "./server.mjs";
import { FAKE_PORT, settings } from "./settings.mjs";

const server = await start(FAKE_PORT);
const child = spawn("npx next build", { shell: true, stdio: "inherit", env: { ...process.env, ...settings(3300) } });
child.on("exit", (code) => {
  server.closeAllConnections();
  server.close();
  process.exitCode = code ?? 1;
});
