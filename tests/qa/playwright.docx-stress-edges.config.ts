import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "docx-stress-edges.qa.ts",
  workers: 1,
  timeout: 180_000,
  reporter: "line",
  outputDir: "../../test-results/docx-stress-edges",
});
