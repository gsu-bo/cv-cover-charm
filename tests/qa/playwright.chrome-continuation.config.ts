import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "chrome-continuation.qa.ts",
  workers: 1,
  reporter: "line",
  timeout: 180_000,
  outputDir: "../../test-results/chrome-continuation",
});
