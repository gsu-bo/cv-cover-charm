import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "cv-layout-fixture-matrix.qa.ts",
  outputDir: "test-results/cv-layout-fixture-matrix",
  reporter: [
    ["line"],
    ["json", { outputFile: resolve("artifacts/cv-layout-fixture-matrix/results.json") }],
  ],
});
