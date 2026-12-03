import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import pagination from "./playwright.pagination.config";

export default defineConfig({
  ...pagination,
  testMatch: "cv-layout-orthogonality.qa.ts",
  workers: 1,
  outputDir: resolve("test-results/cv-layout-orthogonality"),
  reporter: [
    ["line"],
    ["json", { outputFile: resolve("artifacts/cv-layout-orthogonality/results.json") }],
  ],
});
