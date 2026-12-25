import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Type declarations for plain .mjs files; the parser reads them as JS.
    "**/*.d.mts",
    // Agent worktrees live here (gitignored); their builds aren't our source.
    ".claude/**",
  ]),
]);

export default eslintConfig;
