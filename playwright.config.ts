import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.VITRINA_TEST_PORT ?? 3100);
const baseURL = "http://localhost:" + port;
export default defineConfig({
  testDir: "./tests",
  testIgnore: "unit/**",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    viewport: { width: 1366, height: 768 },
    actionTimeout: 12_000,
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
    contextOptions: { reducedMotion: "reduce", locale: "es-CL" },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port " + port,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
