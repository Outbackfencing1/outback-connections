// LOCAL ONLY: checks built pages against scripts/fake-supabase/server.mjs.
// Starts and stops the fake and the site itself. Recordings are off.
//   3300  the site as it runs for real, texts in test mode
//   3301  the same build in practice mode, as a draft preview shows it
import { defineConfig } from "@playwright/test";
import { FAKE_PORT, settings } from "./settings.mjs";

const site = (port: number, extra?: Record<string, string>) => ({
  command: `npx next start -p ${port}`,
  cwd: "../..",
  url: `http://localhost:${port}/robots.txt`,
  env: settings(port, extra),
  reuseExistingServer: false,
  timeout: 60_000,
});

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.LOCAL_APP_URL ?? "http://localhost:3300",
    trace: "off",
    video: "off",
    screenshot: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : undefined,
  },
  webServer: process.env.LOCAL_APP_URL
    ? undefined
    : [
        { command: "node run.mjs", url: `http://localhost:${FAKE_PORT}/__state`, reuseExistingServer: false },
        site(3300),
        site(3301, { SAMPLE_FENCERS: "1", SMS_MODE: "" }),
      ],
});
