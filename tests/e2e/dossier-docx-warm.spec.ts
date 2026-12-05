import { expect, test, type Page } from "@playwright/test";
import { expectUnreviewedDocxBlocked } from "./support/native-docx-fixture";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173";

async function seedWarmDossier(page: import("@playwright/test").Page) {
  await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem(
      "titelblatt:v3",
      JSON.stringify({
        version: 3,
        template: "freundlich",
        data: {
          vorname: "Lea",
          nachname: "Müller",
          beruf: "Informatikerin EFZ",
          lehrbeginn: "August 2027",
          adresse: "Dorfstrasse 12",
          plzOrt: "4535 Hubersdorf",
          telefon: "+41 79 123 45 67",
          email: "lea@example.ch",
          lehrbetrieb: "Beispiel AG",
          ansprechperson: "Herr Thomas Weber",
          betriebAdresse: "Industriestrasse 8",
          ort: "Hubersdorf",
          datum: "15.11.2026",
          showBeilagenOnCover: true,
          beilagen: ["Motivationsschreiben", "Lebenslauf", "Zeugnis"],
        },
      }),
    );
    localStorage.setItem(
      "anschreiben:v1",
      JSON.stringify({
        version: 1,
        data: {
          absenderName: "Lea Müller",
          absenderAdresse: "Dorfstrasse 12",
          absenderPlzOrt: "4535 Hubersdorf",
          absenderTelefon: "+41 79 123 45 67",
          absenderEmail: "lea@example.ch",
          empfaengerFirma: "Beispiel AG",
          empfaengerName: "Herr Thomas Weber",
          empfaengerAdresse: "Industriestrasse 8",
          empfaengerPlzOrt: "4535 Hubersdorf",
          ort: "Hubersdorf",
          datum: "15.11.2026",
          betreff: "Bewerbung um eine Lehrstelle als Informatikerin EFZ",
          anrede: "Guten Tag Herr Weber",
          text: "Die Informatik begeistert mich.\n\nIn der Schule arbeite ich besonders gerne an Projekten, bei denen ich logisch denken und eigene Lösungen ausprobieren kann.\n\nIch freue mich auf Ihre Rückmeldung.",
          gruss: "Freundliche Grüsse",
          unterschrift: "Lea Müller",
          showBeilagen: true,
          beilagen: ["Lebenslauf", "Zeugnis"],
        },
        design: {
          template: "freundlich",
          font: "freundlich",
          colors: {
            primary: "#0f766e",
            secondary: "#f59e0b",
            ink: "#0b1f24",
            bg: "#fff9ef",
          },
        },
      }),
    );
    localStorage.setItem(
      "lebenslauf:v1",
      JSON.stringify({
        version: 6,
        data: {
          titel: "Lebenslauf",
          person: {
            vorname: "Lea",
            nachname: "Müller",
            adresse: "Dorfstrasse 12",
            plzOrt: "4535 Hubersdorf",
            telefon: "+41 79 123 45 67",
            email: "lea@example.ch",
            geburtsdatum: "14.03.2010",
            nationalitaet: "Schweiz",
            untertitel: "Schülerin, 3. Sek B",
            foto: null,
          },
          schule: [
            {
              id: "schule-1",
              zeit: "2023 – heute",
              titel: "Sekundarschule",
              ort: "Hubersdorf",
              beschreibung: "Sek B",
            },
          ],
          erfahrung: [
            {
              id: "erfahrung-1",
              zeit: "2026",
              titel: "Schnupperlehre Informatik",
              ort: "Beispiel AG",
              beschreibung: "Einblick in Support und Webentwicklung",
            },
          ],
          sprachen: [
            { id: "sprache-1", name: "Deutsch", niveau: "Muttersprache" },
            { id: "sprache-2", name: "Englisch", niveau: "Gute Kenntnisse" },
          ],
          hobbys: ["Programmieren", "Volleyball"],
          staerken: ["Zuverlässig", "Neugierig"],
          referenzen: [],
          labels: {},
          hidden: {},
        },
        design: {
          template: "freundlich",
          colors: {
            primary: "#0f766e",
            secondary: "#f59e0b",
            ink: "#0b1f24",
            bg: "#fff9ef",
          },
          bgOpacity: 0.25,
          useElements: false,
        },
      }),
    );
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

async function openDocxOption(page: import("@playwright/test").Page) {
  const exportCard = page.getByRole("button", { name: /Gesamtdossier herunterladen/ });
  await expect(exportCard).toBeEnabled();
  await exportCard.click();
  return page.getByRole("radio", { name: /Bearbeitbares Dossier \(DOCX\)/ });
}

test.describe("Warm DOCX reference download", () => {
  test("Warm dossier with a legacy font keeps the unreviewed Word composition blocked", async ({
    page,
  }) => {
    await seedWarmDossier(page);

    await openDocxOption(page);
    await expectUnreviewedDocxBlocked(page, /Schrift «Sans»/);
  });

  test("mixed Brief/Warm dossier is not offered as a coherent DOCX", async ({ page }) => {
    await seedWarmDossier(page);
    await page.evaluate(() => {
      const cover = JSON.parse(localStorage.getItem("titelblatt:v3") ?? "null");
      if (cover) {
        cover.template = "brief";
        localStorage.setItem("titelblatt:v3", JSON.stringify(cover));
      }
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    const option = await openDocxOption(page);
    await expect(option).toBeDisabled();
  });
});

async function openWarmSection(page: Page, title: string) {
  const section = page.locator(`[data-editor-section-title="${title}"]`);
  const toggle = section.locator("[data-editor-section-toggle]");
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

test("Warm first-page sun stays gold in the actual letter and CV preview", async ({ page }) => {
  for (const [route, scope] of [
    ["anschreiben", "letter"],
    ["lebenslauf", "cv"],
  ] as const) {
    await page.goto(`${BASE_URL}/${route}`);
    await expect(page.locator('[data-editor-ready="true"]')).toBeVisible();
    await openWarmSection(page, "Vorlage");
    await page.getByRole("button", { name: "Warm", exact: true }).click();
    await openWarmSection(page, "Header & Footer");
    await page
      .locator(`[data-dossier-chrome-controls="${scope}"] [data-dossier-header-mode-control]`)
      .selectOption("compact");

    const sheet =
      scope === "letter"
        ? page
            .locator(
              "[data-letter-document-root]:not([data-letter-pagination-measurements]) [data-letter-page]",
            )
            .first()
        : page.locator('[data-export-mode="false"] [data-cv-page]').first();
    const sun = sheet.locator(
      scope === "letter" ? "[data-letter-warm-orb]" : "[data-warm-compact-cv-sun]",
    );
    const layer = scope === "letter" ? sun.locator("..") : sun;
    const slider = page.locator('[data-editor-section-title="Vorlage"]').getByRole("slider");

    await expect(slider).toHaveValue("25");
    await expect(sun).toHaveCSS("background-color", "rgb(245, 158, 11)");
    await expect(layer).toHaveCSS("opacity", "0.9");
    await slider.fill("100");
    await expect(layer).toHaveCSS("opacity", "1");
    await slider.fill("0");
    if (scope === "letter") {
      await expect(layer).toHaveCSS("opacity", "0");
      await expect(sheet.locator('[data-letter-structural-surface="warm-band"]')).toHaveCSS(
        "opacity",
        "1",
      );
    } else {
      await expect(sun).toHaveCount(0);
    }
  }
});
