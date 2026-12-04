import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "letter-complete-body.qa.ts",
  outputDir: "test-results/letter-complete-body",
  workers: 1,
  reporter: "line",
});
