// Settings for running the built site against the fakes. LOCAL ONLY: every
// value is made up, and the "Twilio" address is our own pretend server.
import { FENCER_MOBILES } from "./store.mjs";

export const FAKE_PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54421);
const FAKE = `http://localhost:${FAKE_PORT}`;
const FARMER_MOBILES = ["0491570110"];

export const settings = (appPort, extra = {}) => ({
  NEXT_PUBLIC_SUPABASE_URL: FAKE,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake",
  NEXT_PUBLIC_BASE_URL: `http://localhost:${appPort}`,
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
  URL_SIGNING_SECRET: "fake-signing-value-for-local-checks-only",
  CRON_SECRET: "test-cron",
  SMS_MODE: "test",
  SMS_TEST_NUMBERS: [...FENCER_MOBILES, ...FARMER_MOBILES].join(","),
  TWILIO_ACCOUNT_SID: "ACfake",
  TWILIO_AUTH_TOKEN: "fake",
  TWILIO_FROM: "+61491570000",
  TWILIO_API_BASE: `${FAKE}/twilio`,
  // Blank, so nothing can reach a real inbox even if the shell has a key.
  RESEND_API_KEY: "",
  VERCEL_ENV: "",
  SAMPLE_FENCERS: "",
  ...extra,
});
