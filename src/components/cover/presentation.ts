import { TEMPLATES, type Block, type BlockStyle, type TemplateId } from "./types";
import { dossierThemeFor } from "@/lib/dossier-theme";
import { hasUserStyle } from "./user-style-precedence";

export function coverTextRole(block: Block, template?: TemplateId) {
  if (block.kind !== "text") return undefined;
  if (template === "modern" && block.id === "lehrbeginn" && block.style.bg) return "badge";
  if (block.id === "name") return "name";
  if (block.id === "beruf") return "subtitle";
  if (["eyebrow", "kicker", "kontaktTitel", "anTitel", "beilagenTitel"].includes(block.id))
    return "heading";
  if (["ortDatum", "lehrbeginn"].includes(block.id)) return "muted";
  if (["kontakt", "empfaenger", "beilagen"].includes(block.id)) return "body";
  return undefined;
}

/** Shared visible copy; the saved authored blocks remain immutable. */
export function normalizedCoverLabels(blocks: Block[], contactLabel: string): Block[] {
  return blocks.map((block) => {
    if (block.kind !== "text") return block;
    if (block.id === "kontaktTitel" && !contactLabel.trim() && block.lines.length)
      return { ...block, lines: ["Kontakt"] };
    if (block.id === "beilagenTitel")
      return {
        ...block,
        lines: block.lines.map((line) =>
          typeof line === "string" && line.trim().toLocaleLowerCase("de-CH") === "beilagen:"
            ? line.replace(/:\s*$/, "")
            : line,
        ),
      };
    return block;
  });
}

/** Pure role defaults from the existing dossier theme. Explicit element edits win.
 * Template-specific CSS is outside this contract; native consumers require a declaration.
 */
export function coverTextPresentation(
  block: Block,
  template: TemplateId,
  colors: Record<string, string>,
) {
  const role = coverTextRole(block, template),
    style = { ...block.style };
  const theme = dossierThemeFor(template),
    t = theme.typography;
  const set = <K extends keyof BlockStyle>(key: K, value: BlockStyle[K]) => {
    if (!hasUserStyle(block, key)) style[key] = value;
  };
  if (role === "name") {
    set("weight", t.nameWeight);
    set("tracking", t.nameTrackingEm);
    set("lineHeight", t.nameLineHeight);
  }
  if (role === "subtitle") {
    set("weight", t.subtitleWeight);
    set("tracking", t.subtitleTrackingEm);
    set("lineHeight", t.subtitleLineHeight);
  }
  if (role === "heading") {
    set("weight", theme.headingStyle.weight);
    set("tracking", theme.headingStyle.trackingEm);
    set("lineHeight", theme.headingStyle.lineHeight);
    set("uppercase", theme.headingStyle.uppercase);
  }
  if (role === "body" || role === "muted" || role === "badge") {
    set("weight", t.bodyWeight);
    set("lineHeight", t.bodyLineHeight);
  }
  if (role === "muted") set("opacity", t.mutedOpacity);
  if (["kontaktTitel", "beilagenTitel"].includes(block.id)) {
    set("uppercase", true);
    set("tracking", 0);
  }
  if (role && colors.coverInk) set("color", colors.coverInk);
  return {
    style,
    paintOpacity:
      (role === "heading" || role === "badge") && !hasUserStyle(block, "opacity")
        ? theme.accentTreatment.opacity
        : 1,
  };
}

/** Match the Web's existing authored typography without enabling role defaults on a template. */
export function coverTextPresentationForDocx(
  block: Block,
  template: TemplateId,
  colors: Record<string, string>,
) {
  const profile = TEMPLATES.find((item) => item.id === template)?.authoredCoverPresentation;
  if (profile === "template-values") return { style: block.style, paintOpacity: 1 };
  const presentation = coverTextPresentation(block, template, colors);
  if (template === "blockig" || template === "colorful") {
    // Adopt the Web typographic roles, but keep the already-reviewed authored
    // ink/alpha when type sits over editable paint with an unknown background.
    presentation.style.opacity = block.style.opacity;
    presentation.paintOpacity = 1;
  }
  if (template === "verlauf" && block.id === "lehrbeginn" && presentation.style.bg)
    presentation.style.bg = "#ffffff";
  // These Fresh heroes default to left alignment in CSS; explicit saved
  // element alignment still wins in the editor and native export.
  if (
    (template === ("glow" as TemplateId) || template === ("monoLuxe" as TemplateId) || template === ("studio3" as TemplateId) || template === ("studio2" as TemplateId) || template === ("ledger" as TemplateId) || template === ("prism" as TemplateId) || template === ("orbit" as TemplateId) || template === ("cove" as TemplateId) || template === ("gallery" as TemplateId)) &&
    ["name", "beruf", "lehrbeginn"].includes(block.id) &&
    !hasUserStyle(block, "align")
  )
    presentation.style.align = "left";
  if (template === ("glow" as TemplateId)) {
    if (block.id === "kontaktTitel") {
      presentation.style.color = "primary";
      presentation.style.opacity = 1;
      presentation.paintOpacity = 1;
    }
    if (block.id === "kontakt") {
      presentation.style.color = "ink";
      presentation.style.opacity = 0.9;
    }
  }
  if (template === ("forestFlow" as TemplateId)) {
    const set = <K extends keyof BlockStyle>(key: K, value: BlockStyle[K]) => {
      if (!hasUserStyle(block, key)) presentation.style[key] = value;
    };
    if (!colors.coverInk && ["eyebrow", "ortDatum", "kontaktTitel", "kontakt"].includes(block.id))
      set("color", "#f7faf8");
    if (block.id === "kontakt") {
      set("size", 8.2);
      set("lineHeight", 1.42);
    }
    if (block.id === "ortDatum") {
      set("size", 9.2);
      set("tracking", 0.22);
    }
  }
  return presentation;
}
