import { defineConfig } from "@playwright/test";

const apiUrl = process.env.ACTIVITY_API_URL ?? "http://127.0.0.1:3000";
const useLocalService = !process.env.ACTIVITY_API_URL;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  reporter: "list",
  timeout: 15_000,
  use: {
    baseURL: apiUrl,
  },
  globalSetup: useLocalService
    ? "./test-support/global-setup.mts"
    : undefined,
});
