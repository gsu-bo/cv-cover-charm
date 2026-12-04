import { expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CV_INFO_POSITION_STORAGE_KEY } from "../../src/components/cv/layout";
import { isCoverFamilyDocxQaTemplate } from "../../src/lib/docx-next/cover-family-visibility";
import { BASE_URL, type CanonicalDossier } from "../e2e/support/dossier-gallery-shared";
import { expectUnreviewedDocxBlocked } from "../e2e/support/native-docx-fixture";

export function hasGalleryCvPreview(template: string) {
  return template === "terracotta" || template === "studio3";
}

export function galleryFixtureForDocx(stored: CanonicalDossier, template: string) {
  if (hasGalleryCvPreview(template)) {
    const fixture = structuredClone(stored);
    fixture.cv.design.font = "sans";
    fixture.cv.design.sidebarPct = 0.3;
    return fixture;
  }
  if (template !== "modern" && template !== "brief") return stored;
  const fixture = structuredClone(stored);
  fixture.cover.font = "sans";
  fixture.letter.design.font = "sans";
  fixture.letter.design.fontOverride = "sans";
  fixture.cv.design.font = "sans";
  return fixture;
}

export async function galleryInputHash(page: Page) {
  const input = await page.evaluate(
    (keys) => keys.map((key) => localStorage.getItem(key)),
    [
      "titelblatt:v3",
      "anschreiben:v1",
      "lebenslauf:v1",
      "bewerbungsdossier:chrome:v1",
      "lebenslauf:layout:v1",
      CV_INFO_POSITION_STORAGE_KEY,
      "lebenslauf:photo:v2",
      "lebenslauf:photo-place:v1",
    ],
  );
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

async function captureGalleryCvPreview(page: Page, directory: string, base: string) {
  const bytes = await page.evaluate(async () => {
    const [project, documents, snapshot, profiles, sidebar, builder, renderer] = await Promise.all([
      import(String("/src/lib/dossier-project.ts")) as Promise<
        typeof import("../../src/lib/dossier-project")
      >,
      import(String("/src/lib/dossier-pdf-document.ts")) as Promise<
        typeof import("../../src/lib/dossier-pdf-document")
      >,
      import(String("/src/lib/docx-next/snapshot.ts")) as Promise<
        typeof import("../../src/lib/docx-next/snapshot")
      >,
      import(String("/src/lib/docx-next/brief-fonts.browser.ts")) as Promise<
        typeof import("../../src/lib/docx-next/brief-fonts.browser")
      >,
      import(String("/src/lib/docx-next-sidebar-metrics.browser.tsx")) as Promise<
        typeof import("../../src/lib/docx-next-sidebar-metrics.browser")
      >,
      import(String("/src/lib/docx-next/build-model.ts")) as Promise<
        typeof import("../../src/lib/docx-next/build-model")
      >,
      import(String("/src/lib/docx-next/renderer.ts")) as Promise<
        typeof import("../../src/lib/docx-next/renderer")
      >,
    ]);
    const get = project.readStoredDossierPart;
    const cover = documents.coverPdfDocumentFromSaved(get(project.COVER_STORAGE_KEY));
    const letter = documents.letterPdfDocumentFromSaved(get(project.LETTER_STORAGE_KEY));
    const cv = documents.cvPdfDocumentFromSaved(get(project.CV_STORAGE_KEY));
    if (!cover || !letter || !cv) throw Error("Missing saved dossier for the CV preview.");
    const source = snapshot.captureDossierDocxNextSnapshot(cover, letter, cv, {}, "cv");
    source.settings.fontPolicy = { availableFonts: ["Liberation Sans"] };
    const fonts = await profiles.prepareBriefFontProfile([]);
    try {
      const metrics = await sidebar.captureCvSidebarTextMetrics(source, fonts.profile, false, true);
      const model = builder.buildDossierDocModel(source, {
        exportPart: "cv",
        cvSidebarComposition: "shared-body-stories",
        cvPhotoComposition: "ordinary-picture",
        cvSidebarTextMetrics: metrics,
      });
      if (model.issues.length) throw Error("Unexpected model issues in the mirrored CV preview.");
      const photo = model.cv.blocks.find((block) => block.id === "cv.person.photo");
      if (photo?.kind !== "image" || !photo.measuredPageAnchor)
        throw Error("The CV preview must use the measured photo position.");
      const blob = await renderer.renderDossierDocx(model, {
        part: "cv",
        allowUnacceptedModelIssues: true,
        onDecorationFailure: (id, cause) => {
          throw Error(id, { cause });
        },
      });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    } finally {
      fonts.dispose();
    }
  });
  const file = `${base}--preview.docx`;
  await writeFile(join(directory, file), Buffer.from(bytes));
  return { ...(await documentRecord(directory, file)), part: "cv" as const };
}

// These two existing native model candidates have no product or preview button.
// Capture the ordinary editable model here from the same storage as Web/PDF,
// rather than substituting the older standalone template stress fixtures.
async function captureGalleryNativeDossier(
  page: Page,
  directory: string,
  base: string,
  template: string,
) {
  const bytes = await page.evaluate(async (expected) => {
    const [project, documents, snapshot, builder, renderer] = await Promise.all([
      import(String("/src/lib/dossier-project.ts")) as Promise<
        typeof import("../../src/lib/dossier-project")
      >,
      import(String("/src/lib/dossier-pdf-document.ts")) as Promise<
        typeof import("../../src/lib/dossier-pdf-document")
      >,
      import(String("/src/lib/docx-next/snapshot.ts")) as Promise<
        typeof import("../../src/lib/docx-next/snapshot")
      >,
      import(String("/src/lib/docx-next/build-model.ts")) as Promise<
        typeof import("../../src/lib/docx-next/build-model")
      >,
      import(String("/src/lib/docx-next/renderer.ts")) as Promise<
        typeof import("../../src/lib/docx-next/renderer")
      >,
    ]);
    const get = project.readStoredDossierPart;
    const cover = documents.coverPdfDocumentFromSaved(get(project.COVER_STORAGE_KEY));
    const letter = documents.letterPdfDocumentFromSaved(get(project.LETTER_STORAGE_KEY));
    const cv = documents.cvPdfDocumentFromSaved(get(project.CV_STORAGE_KEY));
    if (
      cover?.template !== expected ||
      letter?.design.template !== expected ||
      cv?.design.template !== expected
    )
      throw Error("Missing or mismatched saved dossier for the native gallery candidate.");
    const source = snapshot.captureDossierDocxNextSnapshot(cover, letter, cv);
    const model = builder.buildDossierDocModel(source, {
      cvContentComposition: "reading-rows",
      cvReadingRhythm: "warm-variants-gallery",
      cvContactComposition: "compact-grid",
    });
    if (model.templateId !== expected || model.issues.length)
      throw Error("Native gallery model reported unsupported settings.");
    const blob = await renderer.renderDossierDocx(model, {
      onDecorationFailure: (id) => {
        throw Error(`Native gallery: could not paint ${id}.`);
      },
    });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, template);
  const file = `${base}--preview.docx`;
  await writeFile(join(directory, file), Buffer.from(bytes));
  return { ...(await documentRecord(directory, file)), roundtripDiagnostic: true as const };
}

type NativeMatrixPart = "cover" | "letter" | "cv";

/** Independent QA sources avoid guessing dossier section boundaries after a native overflow. */
export async function captureNativeGalleryMatrix(
  page: Page,
  directory: string,
  base: string,
  template: string,
  parts: readonly NativeMatrixPart[],
) {
  const records = [];
  for (const part of parts) {
    const result = await page.evaluate(
      async ({ template, part }) => {
        const [project, documents, snapshot, builder, renderer] = await Promise.all([
          import(String("/src/lib/dossier-project.ts")) as Promise<
            typeof import("../../src/lib/dossier-project")
          >,
          import(String("/src/lib/dossier-pdf-document.ts")) as Promise<
            typeof import("../../src/lib/dossier-pdf-document")
          >,
          import(String("/src/lib/docx-next/snapshot.ts")) as Promise<
            typeof import("../../src/lib/docx-next/snapshot")
          >,
          import(String("/src/lib/docx-next/build-model.ts")) as Promise<
            typeof import("../../src/lib/docx-next/build-model")
          >,
          import(String("/src/lib/docx-next/renderer.ts")) as Promise<
            typeof import("../../src/lib/docx-next/renderer")
          >,
        ]);
        const get = project.readStoredDossierPart;
        const cover = documents.coverPdfDocumentFromSaved(get(project.COVER_STORAGE_KEY));
        const letter = documents.letterPdfDocumentFromSaved(get(project.LETTER_STORAGE_KEY));
        const cv = documents.cvPdfDocumentFromSaved(get(project.CV_STORAGE_KEY));
        if (
          cover?.template !== template ||
          letter?.design.template !== template ||
          cv?.design.template !== template
        )
          throw Error("Missing or mismatched saved dossier for the native gallery matrix.");
        const source = snapshot.captureDossierDocxNextSnapshot(cover, letter, cv, {}, part);
        const compactCv =
          part === "cv" && source.settings.cvLayout === "classic" && !source.cv.design.useElements;
        const model = builder.buildDossierDocModel(source, {
          exportPart: part,
          ...(part === "cover" ? { coverPagination: "native-gallery" as const } : {}),
          ...(part === "letter" ? { letterPagination: "native-gallery" as const } : {}),
          ...(compactCv
            ? ({
                cvContentComposition: "reading-rows",
                cvReadingRhythm: "native-pagination-qa",
                cvContactComposition: "compact-grid",
              } as const)
            : {}),
        });
        if (model.templateId !== template || model.exportPart !== part)
          throw Error("The native gallery model selected a different template or part.");
        const blob = await renderer.renderDossierDocx(model, {
          // A gallery-only measurement of the candidate, never a product export.
          allowUnacceptedModelIssues: true,
          onDecorationFailure: (id, cause) => {
            throw Error(id, { cause });
          },
        });
        return {
          bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
          modelIssues: [...new Set(model.issues.map((issue) => issue.code))].sort(),
        };
      },
      { template, part },
    );
    const file = `${base}--native-${part}.docx`;
    await writeFile(join(directory, file), Buffer.from(result.bytes));
    records.push({
      ...(await documentRecord(directory, file)),
      part,
      modelIssues: result.modelIssues,
    });
  }
  return records;
}

async function documentRecord(directory: string, file: string) {
  const bytes = await readFile(join(directory, file));
  expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  return {
    status: "exported" as const,
    file,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

export async function captureGalleryDocx(
  page: Page,
  directory: string,
  base: string,
  template: string,
) {
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
  const dialog = page.getByRole("dialog", { name: "Dossier herunterladen" });
  const docx = dialog.getByRole("radio", { name: "Bearbeitbares Dossier (DOCX)" });
  const designIssue = dialog.locator("[data-dossier-docx-design-issue]");
  let regular:
    | Awaited<ReturnType<typeof documentRecord>>
    | { status: "blocked"; reason: string | undefined };
  // Canonical parity uses the legacy font fixture. Keep the normal download
  // blocked here even for reviewed profiles that require explicit Sans.
  const blockedReason = ["freundlich", "neon", "verlauf", "citrus", "edge", "glow", "horizon", "sunrise", "violetPulse", "studio2", "warm2", "warm3", "verlauf2", "verlauf3", "ledger", "prism", "orbit", "cove", "ribbon", "diagonal", "gallery"].includes(template)
    ? /Schrift «Sans»/
    : undefined;
  if (template === "modern" || (template === "brief" && (await docx.isEnabled()))) {
    await expect(docx, (await designIssue.allTextContents()).join(" ")).toBeEnabled();
    await docx.click();
    const button = dialog.getByRole("button", { name: "DOCX herunterladen", exact: true });
    await expect(button).toBeEnabled();
    const download = page.waitForEvent("download");
    await button.click();
    const file = `${base}--regular.docx`;
    await (await download).saveAs(join(directory, file));
    regular = await documentRecord(directory, file);
    if (template === "modern") return { regular, preview: { status: "not-configured" } };
  } else {
    await expectUnreviewedDocxBlocked(page, template === "brief" ? /Word|PDF|Sans/ : blockedReason);
    const reason = (await designIssue.textContent())?.trim();
    expect(reason).toBeTruthy();
    regular = { status: "blocked", reason };
  }

  if (hasGalleryCvPreview(template))
    return { regular, preview: await captureGalleryCvPreview(page, directory, base) };
  if (template === "warm2" || template === "warm3")
    return { regular, preview: await captureGalleryNativeDossier(page, directory, base, template) };
  const family = isCoverFamilyDocxQaTemplate(template);
  if (template !== "brief" && !family) return { regular, preview: { status: "not-configured" } };

  const flag = family ? "docx-next-cover-family-qa" : "docx-next-brief-qa";
  if (family) {
    const rejection = await page.evaluate(async () => {
      const path = "/src/lib/cover-family-docx-next-export.ts";
      const { createSavedCoverFamilyDocxNext } = await import(path);
      try {
        await createSavedCoverFamilyDocxNext();
      } catch (error) {
        return String(error);
      }
      return null;
    });
    expect(rejection).toContain("Testexport ist nicht aktiviert");
  }
  await page.goto(`${BASE_URL}/?${flag}=1`, { waitUntil: "networkidle" });
  if (family) {
    // The diagnostic URL must not silently unlock either normal DOCX route.
    await page.getByRole("button", { name: /Gesamtdossier herunterladen/ }).click();
    await expectUnreviewedDocxBlocked(page, blockedReason);
    const standalone = await page.evaluate(async () => {
      const path = "/src/lib/docx-next/app-source.ts";
      const { savedAppDocxNextAvailability } = await import(path);
      return savedAppDocxNextAvailability("cover");
    });
    expect(standalone.available).toBe(false);
    // The canonical gallery uses the unchanged Cabin cover fixture. Approved
    // Sans profiles remain blocked here for the actual font, not the template.
    expect(standalone.reason).toMatch(
      template === "freundlich" || template === "neon" || template === "verlauf" ? /Schrift «Sans»/ : /Titelblatt.*Modern/,
    );
  }
  const bytes = await page.evaluate(
    async ({ expected, family }) => {
      const path = family
        ? "/src/lib/cover-family-docx-next-export.ts"
        : "/src/lib/brief-docx-next-export.ts";
      const exporter = await import(path);
      const { blob, model } = await (family
        ? exporter.createSavedCoverFamilyDocxNext(
            expected === "neon" || expected === "verlauf" || expected === "freundlich"
              ? { cvProfile: "compact-gallery" }
              : {},
          )
        : exporter.createSavedBriefDocxNext());
      if (model.templateId !== expected || model.issues.length)
        throw Error(`Unexpected ${expected} document model.`);
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    },
    { expected: template, family },
  );
  const file = `${base}--preview.docx`;
  await writeFile(join(directory, file), Buffer.from(bytes));
  return {
    regular,
    preview: {
      ...(await documentRecord(directory, file)),
      ...(family
        ? { pageCountDiagnostic: true as const, cvPortraitDiagnostic: true as const }
        : {}),
    },
  };
}
