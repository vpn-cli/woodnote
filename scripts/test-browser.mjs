// Runs the browser test in one browser: node scripts/test-browser.mjs firefox (or chrome, webkit).
// Firefox and WebKit are Playwright's builds: install them once with
// npx playwright-core install firefox webkit. WebKit on Windows has no Web Audio, so test it on Linux or macOS.
import { spawnSync } from "node:child_process";

const browser = process.argv[2] ?? "chrome";
const { status } = spawnSync(process.execPath, ["--test", "test/browser.test.mjs"], {
  stdio: "inherit",
  env: { ...process.env, WOODNOTE_BROWSER: browser },
});
process.exit(status ?? 1);
