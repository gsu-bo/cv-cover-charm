import { FONT_STACKS, lineText, type Block } from "@/components/cover/types";

// Closed, bounded profile already exercised by the Brief prototype. The local
// face and actual Web stack must have matching metrics; family names alone do
// not certify fonts installed in a different application (Microsoft Word).
const SANS_PROFILES = [
  {
    name: "Arial",
    regular: ["Arial", "ArialMT"],
    bold: ["Arial Bold", "Arial-BoldMT"],
    italic: ["Arial Italic", "Arial-ItalicMT"],
    boldItalic: ["Arial Bold Italic", "Arial-BoldItalicMT"],
  },
  {
    name: "Liberation Sans",
    regular: ["Liberation Sans", "LiberationSans"],
    bold: ["Liberation Sans Bold", "LiberationSans-Bold"],
    italic: ["Liberation Sans Italic", "LiberationSans-Italic"],
    boldItalic: ["Liberation Sans Bold Italic", "LiberationSans-BoldItalic"],
  },
] as const;
const TIMES_PROFILES = [
  {
    name: "Times New Roman",
    regular: ["Times New Roman", "TimesNewRomanPSMT"],
    bold: ["Times New Roman Bold", "TimesNewRomanPS-BoldMT"],
    italic: ["Times New Roman Italic", "TimesNewRomanPS-ItalicMT"],
    boldItalic: ["Times New Roman Bold Italic", "TimesNewRomanPS-BoldItalicMT"],
  },
  {
    name: "Liberation Serif",
    regular: ["Liberation Serif", "LiberationSerif"],
    bold: ["Liberation Serif Bold", "LiberationSerif-Bold"],
    italic: ["Liberation Serif Italic", "LiberationSerif-Italic"],
    boldItalic: ["Liberation Serif Bold Italic", "LiberationSerif-BoldItalic"],
  },
] as const;

const PROBE = "MWil 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz ÄÖÜäöüéèàß";
// The bounded profile covers western application text, not arbitrary fallback
// glyphs. A wider script/font policy needs its own Word acceptance evidence.
const LATIN =
  /^[\t\n\r\x20-\x7e\u00a0-\u00ac\u00ae-\u00ff\u0152\u0153\u2010-\u201f\u2022\u2026\u20ac]*$/u;
export const briefFontTextSupported = (text: string) => LATIN.test(text);

export async function fontDeadline<T>(promise: Promise<T>, timeoutMs = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Brief DOCX Next: Schriftmessung nicht verfügbar (Zeitlimit).")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Browser-only validation. No font bytes, DOM geometry or font API enters the model. */
export async function prepareBriefFontProfile(
  blocks: Block[],
  allowedWeights = [400, 600, 700],
  {
    allowItalic = false,
    fontKey = "sans",
    allowInlineTitle = false,
  }: {
    allowItalic?: boolean;
    fontKey?: "sans" | "times" | "freundlich";
    allowInlineTitle?: boolean;
  } = {},
) {
  const profiles = fontKey === "times" ? TIMES_PROFILES : SANS_PROFILES;
  const wordFace = profiles[0].name;
  const fontLabel =
    fontKey === "freundlich" ? "Cabin" : fontKey === "times" ? "Times New Roman" : "Sans";
  if (typeof document === "undefined" || typeof FontFace === "undefined" || !document.fonts)
    throw new Error("Brief DOCX Next: Schriftmessung benötigt einen unterstützten Browser.");
  const visible = blocks.filter(
    (b) =>
      !b.style.hidden &&
      b.kind !== "shape" &&
      (b.kind !== "text" || b.lines.some((line) => lineText(line).trim())),
  );
  for (const b of visible) {
    const text = b.lines.map(lineText).join("\n");
    if (
      b.style.font !== fontKey ||
      (b.style.italic && !allowItalic) ||
      !allowedWeights.includes(b.style.weight) ||
      !briefFontTextSupported(text) ||
      b.lines.some(
        (line) =>
          typeof line !== "string" &&
          line.some(
            (run) =>
              run.weight !== undefined &&
              run.weight !== b.style.weight &&
              !(allowInlineTitle && b.id === "beruf" && allowedWeights.includes(run.weight)),
          ),
      )
    )
      throw new Error(
        `Brief DOCX Next: Nicht unterstützte Schrift oder Textformatierung in «${b.id}». Das geprüfte Profil unterstützt ${fontLabel} und westeuropäische Zeichen.`,
      );
  }
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) throw new Error("Brief DOCX Next: Schriftmessung ist nicht verfügbar.");
  await fontDeadline(document.fonts.ready);
  const styles =
    allowItalic && visible.some((b) => b.style.italic) ? ["normal", "italic"] : ["normal"];
  if (fontKey === "freundlich") {
    // Measure the exact bundled preview face. The Word output names Trebuchet MS,
    // whose metrics are verified separately in the document application.
    const requests = styles.flatMap((style) =>
      [400, 700].map((weight) => `${style} ${weight} 48px "Cabin"`),
    );
    const loaded = await fontDeadline(
      Promise.all(requests.map((request) => document.fonts.load(request, PROBE))),
    );
    const verify = () => {
      if (
        loaded.some((faces) => !faces.some((face) => face.status === "loaded")) ||
        !requests.every((request) => document.fonts.check(request, PROBE))
      )
        throw Error("DOCX Next: Die Vorschau-Schrift Cabin konnte nicht geladen werden.");
    };
    verify();
    return {
      profile: "brief-freundlich-v1; browser=Cabin; Word=Trebuchet MS",
      verify,
      dispose: () => {},
    };
  }
  const fingerprint = (family: string, weight: number, text: string, style: string) => {
    canvas.font = `${style} ${weight} 48px ${family}`;
    const m = canvas.measureText(text);
    const values = [
      m.width,
      m.actualBoundingBoxLeft,
      m.actualBoundingBoxRight,
      m.actualBoundingBoxAscent,
      m.actualBoundingBoxDescent,
      m.fontBoundingBoxAscent,
      m.fontBoundingBoxDescent,
    ];
    if (!values.every(Number.isFinite))
      throw new Error("Brief DOCX Next: Der Browser liefert keine vollständigen Schriftmesswerte.");
    return values;
  };
  let mismatch: unknown;
  for (const profile of profiles) {
    const faces = styles.flatMap((style) =>
      [400, 700].map((weight) => {
        const family = "DocxNextBrief" + profile.name.replaceAll(" ", "") + weight + style;
        const names =
          style === "italic"
            ? weight === 400
              ? profile.italic
              : profile.boldItalic
            : weight === 400
              ? profile.regular
              : profile.bold;
        return new FontFace(family, names.map((name) => 'local("' + name + '")').join(", "), {
          weight: String(weight),
          style,
        });
      }),
    );
    try {
      await fontDeadline(Promise.all(faces.map((face) => face.load())));
    } catch (error) {
      if (error instanceof Error && error.message.includes("Zeitlimit")) throw error;
      continue;
    }
    faces.forEach((face) => document.fonts.add(face));
    const dispose = () => faces.forEach((face) => document.fonts.delete(face));
    const verify = () => {
      if (document.fonts.status !== "loaded")
        throw new Error(
          "Brief DOCX Next: Schriften haben sich geändert. Bitte erneut exportieren.",
        );
      for (const style of styles)
        for (const weight of new Set([400, 600, 700, ...visible.map((b) => b.style.weight)])) {
          for (const text of [
            PROBE,
            ...visible.map((b) => {
              const text = b.lines.map(lineText).join(" ");
              return b.style.uppercase ? text.toUpperCase() : text;
            }),
          ]) {
            const actual = fingerprint(FONT_STACKS[fontKey], weight, text, style);
            // Compare system-family realization with system-family realization.
            // A local() FontFace registered under an alias can use different
            // browser metrics even for the same installed font; its load is an
            // availability check, not the measurement reference.
            const expected = fingerprint(
              `"${profile.name}"`,
              weight >= 600 ? 700 : 400,
              text,
              style,
            );
            if (actual.some((n, i) => Math.abs(n - expected[i]) > 0.001))
              throw new Error(
                `DOCX Next: Die aktuelle Browser-Ersatzschrift passt nicht zu «${wordFace}» oder «${profiles[1].name}».`,
              );
          }
        }
    };
    try {
      verify();
      return {
        profile: `brief-${fontKey}-v1; browser=${profile.name}; Word=${wordFace}; target-font-identity=unverified`,
        verify,
        dispose,
      };
    } catch (error) {
      dispose();
      mismatch = error;
      // A present Arial face may differ from the actual Web fallback. Try only
      // the other declared profile; never accept an arbitrary fallback font.
      if (profile === profiles[profiles.length - 1]) throw error;
    }
  }
  if (mismatch) throw mismatch;
  throw new Error(
    `DOCX Next: «${wordFace}» oder «${profiles[1].name}» ist im Browser nicht verfügbar.`,
  );
}
