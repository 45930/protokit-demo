import { defineConfig, devices } from "@playwright/test";

// E2E config notes:
// - Uses next build && next start. Production build matches what users see, and
//   the precompile cache only fully shines in next start (next dev has a
//   different module cache lifecycle).
// - workers: 1 because parallel browsers compile o1js in parallel and exhaust
//   laptop RAM. Tests are also written to share state (serial mode).
// - Long timeouts: each prove takes ~5–25s, full operator flow is ~5 actions.
// - --enable-features=SharedArrayBuffer + COOP/COEP are how o1js's WASM
//   threading works in the browser. The Next config sets the headers; this
//   flag tells Chromium to honor them.
export default defineConfig({
  testDir: "./tests",
  timeout: 600_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: ["--enable-features=SharedArrayBuffer"],
        },
      },
    },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
