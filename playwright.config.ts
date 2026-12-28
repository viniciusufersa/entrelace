import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4290";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 2,
  timeout: 60000,
  // Sem limite próprio, uma ação presa consumiria o teste inteiro sem dizer em que linha parou.
  use: {
    actionTimeout: 15000,
    baseURL,
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
  },
});
