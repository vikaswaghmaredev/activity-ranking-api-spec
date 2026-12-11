import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  reporter: "list",
  timeout: 15_000,
  use: {
    baseURL: process.env.ACTIVITY_API_URL ?? "http://127.0.0.1:3000",
  },
});
