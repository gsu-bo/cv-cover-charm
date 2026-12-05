import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "native-pagination-matrix.qa.ts",
  workers: 1,
  reporter: "line",
  outputDir: resolve("test-results/native-pagination-matrix"),
});
