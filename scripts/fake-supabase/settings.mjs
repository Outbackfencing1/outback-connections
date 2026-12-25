// Settings for running the built site against the fakes. LOCAL ONLY: every
// value is made up.
export const FAKE_PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54421);

export const settings = (appPort, extra = {}) => ({
  NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${FAKE_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake",
  NEXT_PUBLIC_BASE_URL: `http://localhost:${appPort}`,
  SUPABASE_SERVICE_ROLE_KEY: "fake-service",
  URL_SIGNING_SECRET: "fake-signing-value-for-local-checks-only",
  CRON_SECRET: "test-cron",
  // Blank, so nothing can reach a real inbox even if the shell has a key.
  RESEND_API_KEY: "",
  VERCEL_ENV: "",
  SAMPLE_FENCERS: "",
  ...extra,
});
