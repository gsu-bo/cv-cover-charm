import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "free-elements.qa.ts",
  outputDir: "test-results/free-elements",
  workers: 1,
  use: { ...pagination.use, actionTimeout: 15_000 },
  reporter: "line",
});
