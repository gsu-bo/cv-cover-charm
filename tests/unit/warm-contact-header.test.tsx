import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NEXT_TEMPLATES } from "../../src/lib/docx-next/templates";
import { TEMPLATES } from "../../src/components/cover/types";
import { LetterSheetBackground } from "../../src/components/letter/LetterSheetBackground";
import { DossierHeaderFooterChrome } from "../../src/components/dossier/DossierHeaderFooterChrome";
import { DEFAULT_DOSSIER_CHROME_OPTIONS } from "../../src/lib/dossier-chrome";

const contact = {
  name: "Lea Müller",
  address: "Dorfstrasse 12",
  place: "4535 Hubersdorf",
  phone: "079 123 45 67",
  email: "lea.mueller@example.ch",
};

const colors = {
  primary: "#0f766e",
  secondary: "#f59e0b",
  accent: "#f59e0b",
};

describe("Warm contact header", () => {
  test("keeps stacked contact details and approved gold ring/orb decoration together", () => {
    const markup = renderToStaticMarkup(
      createElement(DossierHeaderFooterChrome, {
        scope: "cv",
        template: "freundlich",
        colors,
        contact,
        options: {
          ...DEFAULT_DOSSIER_CHROME_OPTIONS,
          headerMode: "contact",
          headerTextLayout: "stacked",
          headerGapMm: 4,
        },
      }),
    );

    expect(markup).toContain('data-dossier-header-text-layout="stacked"');
    expect(markup).toContain("data-dossier-integrated-contact");
    expect(markup).toContain("data-warm-contact-gold-ring");
    expect(markup).toContain("data-warm-contact-gold-orb");
    expect(markup).toContain("width:92mm");
    expect(markup).toContain("right:-24mm");
    expect(markup).toContain("top:-41mm");
    expect(markup).toContain("width:72mm");
    expect(markup).toContain("right:-13mm");
    expect(markup).toContain("top:-31mm");
    expect(markup).not.toContain("data-warm-contact-gold-dot");
    expect(markup).toContain(contact.name);
    expect(markup).toContain(contact.email);
  });

  test("only Warm gets the compact first-page gold sun in both documents", () => {
    expect(Object.values(NEXT_TEMPLATES).filter((template) => template.interiorCornerSignature)
      .map((template) => template.id)).toEqual(["freundlich"]);
    for (const { id } of TEMPLATES) {
      const options = { ...DEFAULT_DOSSIER_CHROME_OPTIONS, headerMode: "compact" as const };
      const cv = renderToStaticMarkup(createElement(DossierHeaderFooterChrome, {
        scope: "cv", template: id, colors, contact, options,
      }));
      const letter = renderToStaticMarkup(createElement(LetterSheetBackground, {
        template: id, colors, headerMode: "compact", pageIndex: 0,
      }));
      expect(cv.includes("data-warm-compact-cv-sun"), id).toBe(id === "freundlich");
      expect(letter.includes("data-letter-warm-orb"), id).toBe(id === "freundlich");
    }
  });

  test("uses the requested Warm header height through 80 mm", () => {
    const markup = renderToStaticMarkup(
      createElement(DossierHeaderFooterChrome, {
        scope: "cv",
        template: "freundlich",
        colors,
        contact,
        options: {
          ...DEFAULT_DOSSIER_CHROME_OPTIONS,
          headerMode: "contact",
          headerTextLayout: "stacked",
          headerHeightMm: 80,
          headerGapMm: 4,
        },
      }),
    );

    expect(markup).toContain('data-dossier-header-height-mm="80"');
    expect(markup).toContain("height:80mm");
    expect(markup).toContain("data-warm-contact-gold-ring");
    expect(markup).toContain("data-warm-contact-gold-orb");
  });

  test("does not force Warm decoration into compact, none or continuation headers", () => {
    for (const headerMode of ["compact", "none"] as const) {
      const markup = renderToStaticMarkup(
        createElement(DossierHeaderFooterChrome, {
          scope: "cv",
          template: "freundlich",
          colors,
          contact,
          options: { ...DEFAULT_DOSSIER_CHROME_OPTIONS, headerMode },
        }),
      );
      expect(markup).not.toContain("data-warm-contact-gold-ring");
      expect(markup).not.toContain("data-warm-contact-gold-orb");
    }

    const continuation = renderToStaticMarkup(
      createElement(DossierHeaderFooterChrome, {
        scope: "cv",
        template: "freundlich",
        colors,
        contact,
        pageIndex: 1,
        options: { ...DEFAULT_DOSSIER_CHROME_OPTIONS, headerMode: "contact" },
      }),
    );
    expect(continuation).not.toContain("data-warm-contact-gold-ring");
    expect(continuation).not.toContain("data-warm-contact-gold-orb");
  });
});
