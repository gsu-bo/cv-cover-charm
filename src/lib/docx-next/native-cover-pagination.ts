import type { TemplateDefinition } from "./templates";

// The short Web covers of the measured families keep contact/attachments down
// to about 278–284 mm. Reserve that room for native flow, without moving the
// artwork or making a single-page promise for arbitrarily long text.
type CoverFlowProfile = Readonly<{
  bottomMm: number;
  topMm?: number;
  heroLeadMm?: number;
  metadataLeadMm?: number;
  metadataLineHeightCap?: number;
}>;

const profiles: Readonly<Record<string, CoverFlowProfile>> = {
  // Citrus text ends at 269.5 mm; its final table boundary needs a further
  // 2 mm in Writer. A body-only margin avoids touching the gradient artwork.
  citrus: { bottomMm: 18 },
  klassisch: { bottomMm: 14, metadataLeadMm: 16, metadataLineHeightCap: 1.15 },
  edel: { bottomMm: 14, metadataLeadMm: 31, metadataLineHeightCap: 1.15 },
  edelDark: { bottomMm: 14, metadataLeadMm: 31, metadataLineHeightCap: 1.15 },
  pastell: { bottomMm: 14, metadataLeadMm: 9, metadataLineHeightCap: 1.15 },
  // These two used the largest inherited photo lead relative to Web.
  orbit: { bottomMm: 13, topMm: 16, heroLeadMm: 12, metadataLineHeightCap: 1.15 },
  cove: { bottomMm: 13, topMm: 16, heroLeadMm: 10, metadataLineHeightCap: 1.15 },
};

export function nativeCoverPagination(template: TemplateDefinition): TemplateDefinition {
  const profile = Object.hasOwn(profiles, template.id) ? profiles[template.id] : undefined;
  if (!profile) return template;
  const margins = { ...template.margins, ...template.cover.margins };
  return {
    ...template,
    cover: {
      ...template.cover,
      margins: {
        ...margins,
        top: profile.topMm ?? margins.top,
        bottom: profile.bottomMm,
      },
      heroLeadMm: profile.heroLeadMm ?? template.cover.heroLeadMm,
      metadataLineHeightCap: profile.metadataLineHeightCap,
      rows: template.cover.rows?.map((row) =>
        profile.metadataLeadMm !== undefined && row.fields.flat().includes("kontakt")
          ? { ...row, beforeMm: profile.metadataLeadMm }
          : row,
      ),
    },
  };
}
