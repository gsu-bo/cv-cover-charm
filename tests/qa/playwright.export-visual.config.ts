import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  webServer: { ...pagination.webServer!, url: "http://127.0.0.1:4173/", timeout: 150_000 },
  testMatch: "export-visual.qa.ts",
  timeout: 180_000,
  workers: 3,
  reporter: "line",
  use: {
    ...pagination.use,
    launchOptions: {
      executablePath: process.env.QA_CHROMIUM,
      args: ["--disable-dev-shm-usage"],
    },
  },
});
