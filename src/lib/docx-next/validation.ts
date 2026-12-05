import { walkBlocks, type DossierDocModel } from "./model";
import type { WordPackage } from "./package";
import { validateDecoration } from "./decoration";
import { fontDefinition } from "./fonts";
import { decorationPageGeometry } from "./page-artwork";
import { parallelFlowTable, validateCellDecoration } from "./parallel-flow";
import { planCellRowSpans } from "./native-cell";
import { imageZoneTable } from "./image-zone";

/** Validate known semantic structures and package parts, never visible text occurrence. */
export function validateWordPackage(pkg: WordPackage, model: DossierDocModel): void {
  for (const path of [
    "word/document.xml",
    "word/styles.xml",
    "word/settings.xml",
    "word/fontTable.xml",
    "word/numbering.xml",
    "docProps/core.xml",
  ])
    if (!pkg.parts.has(path)) throw new Error(`DOCX Next missing required part ${path}`);
  for (const rel of pkg.relationships) {
    if (rel.source && !pkg.parts.has(rel.source))
      throw new Error(`DOCX Next relationship source missing ${rel.source}`);
    const base = rel.source.slice(0, rel.source.lastIndexOf("/") + 1);
    if (!pkg.parts.has(base + rel.target))
      throw new Error(`DOCX Next relationship target missing ${base + rel.target}`);
  }
  validateDossierDocModel(model);
}
export function validateDossierDocModel(model: DossierDocModel): void {
  if (model.floatingTableTextFlow !== undefined && model.floatingTableTextFlow !== "all-pages")
    throw new Error("DOCX Next invalid floating table continuation policy");
  fontDefinition(model.theme.font);
  const embeddedCabin = model.fonts.embedding === "cabin";
  if (
    (model.fonts.embedding !== "disabled" && !embeddedCabin) ||
    (embeddedCabin &&
      (model.exportPart !== "cv" ||
        model.cv.layout.mode !== "sidebar" ||
        model.cv.layout.side !== "right" ||
        !["terracotta", "studio3"].includes(model.templateId)))
  )
    throw new Error("DOCX Next unsupported font embedding policy");
  const ids = new Set<string>();
  for (const part of [model.cover, model.letter, model.cv]) {
    const cabinInCv = embeddedCabin && part.id === "cv";
    if (
      (part.headerFrames?.length || part.headerImages?.length) &&
      (part.id === "cover" ||
        !part.firstHeader ||
        [...(part.headerFrames ?? []), ...(part.headerImages ?? [])].some(
          (b) => !["first", "continuation"].includes(b.repeat),
        ))
    )
      throw Error("DOCX Next invalid measured header story");
    if (
      part.firstFooter !== undefined &&
      (!part.firstHeader ||
        !Array.isArray(part.firstFooter) ||
        part.firstFooter.some((block) => block.kind !== "paragraph"))
    )
      throw new Error(`DOCX Next invalid first footer story ${part.id}`);
    if (
      part.blocks.some((block) =>
        walkBlocks([block]).some(
          (child) => child.kind === "parallel-flow" && child.rowAlignment !== "semantic",
        ),
      ) &&
      (part.header.length > 0 || part.firstHeader !== undefined)
    )
      throw new Error(
        `DOCX Next parallel flow with running headers is unsupported: ${part.id}; native pagination acceptance is pending`,
      );
    if (
      part.layout.mode === "sidebar" &&
      !part.blocks.some(
        (block) =>
          block.kind === "parallel-flow" ||
          (block.kind === "table" &&
            block.id === "cv.sidebar" &&
            ((block.bodyBoundary === "paragraph" && block.bodyBoundaryKeepNext === true) ||
              (block.bodyBoundary === "section-start" &&
                (block.bodyBoundaryKeepNext === undefined ||
                  block.bodyBoundaryKeepNext === false))) &&
            !block.position &&
            (block.rows.length === 1 ||
              (block.rows.length > 1 &&
                block.bodyBoundary === "section-start" &&
                part.page.footerDistanceMm === 0 &&
                !part.footer.length &&
                !part.firstFooter?.length)) &&
            block.rows.every(
              (row, index) =>
                row.cells.length === 3 &&
                row.cells[1].length === 0 &&
                (index === 0 || row.cells[0].length > 0 || row.cells[2].length > 0) &&
                row.keepTogether === false &&
                !row.cellRowSpans,
            )),
      )
    )
      throw new Error(`DOCX Next sidebar requires native parallel flow: ${part.id}`);
    const margins = part.page.margins;
    if (
      part.firstPageChromePaintOwner !== undefined &&
      (part.firstPageChromePaintOwner !== "body" ||
        part.id === "cover" ||
        part.pagePaintComposition !== "single-asset" ||
        part.pagePaintCoverage !== "native-grid" ||
        !part.firstHeader ||
        part.headerFrames?.length ||
        part.headerImages?.length ||
        [...part.header, ...part.firstHeader, ...part.footer, ...(part.firstFooter ?? [])].some(
          (p) => p.runs.some((r) => r.text.trim()),
        ))
    )
      throw Error("DOCX Next body page paint requires empty compact first-page chrome");
    if (part.pagePaintComposition !== undefined && part.pagePaintComposition !== "single-asset")
      throw new Error(`DOCX Next invalid page paint composition ${part.id}`);
    if (
      part.pagePaintCoverage !== undefined &&
      (part.pagePaintCoverage !== "native-grid" ||
        part.pagePaintComposition !== "single-asset" ||
        part.id === "cover")
    )
      throw Error("DOCX Next invalid native page paint coverage");
    if (
      [...part.artwork, ...(part.headerShapes ?? [])].some((value) => value.repeat) &&
      !part.firstHeader
    )
      throw new Error(`DOCX Next scoped artwork needs an explicit first header ${part.id}`);
    if (
      ![
        ...Object.values(margins),
        part.page.widthMm,
        part.page.heightMm,
        part.page.headerDistanceMm,
        part.page.footerDistanceMm,
      ].every(Number.isFinite)
    )
      throw new Error("DOCX Next invalid page geometry");
    if (
      Math.min(...Object.values(margins)) < 0 ||
      part.page.widthMm - margins.left - margins.right < 30 ||
      part.page.heightMm - margins.top - margins.bottom < 30
    )
      throw new Error("DOCX Next page has no usable content area");
    if (
      Math.min(part.page.headerDistanceMm, part.page.footerDistanceMm) < 0 ||
      Math.max(part.page.headerDistanceMm, part.page.footerDistanceMm) >= part.page.heightMm
    )
      throw new Error("DOCX Next invalid chrome geometry");
    for (const artwork of part.artwork) {
      if (ids.has(artwork.id))
        throw new Error(`DOCX Next duplicate semantic identity ${artwork.id}`);
      ids.add(artwork.id);
      if (
        artwork.semanticText !== false ||
        (artwork.repeat !== undefined && !["first", "continuation"].includes(artwork.repeat)) ||
        ![artwork.xMm, artwork.yMm, artwork.widthMm, artwork.heightMm].every(Number.isFinite) ||
        Math.min(artwork.xMm, artwork.yMm) < 0 ||
        Math.min(artwork.widthMm, artwork.heightMm) <= 0 ||
        artwork.xMm + artwork.widthMm > part.page.widthMm ||
        artwork.yMm + artwork.heightMm > part.page.heightMm ||
        ![artwork.fill.color, artwork.fill.endColor ?? artwork.fill.color].every((value) =>
          /^[0-9A-F]{6}$/.test(value),
        )
      )
        throw new Error(`DOCX Next invalid artwork ${artwork.id}`);
    }
    for (const block of walkBlocks([
      ...part.blocks,
      ...part.header,
      ...(part.firstHeader ?? []),
      ...part.footer,
      ...(part.firstFooter ?? []),
      ...(part.headerShapes ?? []),
      ...(part.headerFrames ?? []),
      ...(part.headerImages ?? []),
    ])) {
      if (ids.has(block.id)) throw new Error(`DOCX Next duplicate semantic identity ${block.id}`);
      ids.add(block.id);
      if (
        block.kind === "paragraph" &&
        (block.fieldControls !== undefined || block.tabStopsMm !== undefined)
      ) {
        const nativeContactRow =
          block.controlPlacement === "field-runs" &&
          block.role === "contact" &&
          (part.header.includes(block) || part.firstHeader?.includes(block)) &&
          block.tabStopsMm === undefined;
        if (
          (!nativeContactRow && !part.headerFrames?.some((f) => f.paragraphs.includes(block))) ||
          block.fieldControls !== true ||
          block.tabStopsMm?.some(
            (n, i, a) => !Number.isFinite(n) || n <= 0 || (i > 0 && n <= a[i - 1]),
          )
        )
          throw Error("DOCX Next invalid authored header tabs");
      }
      if (block.kind === "paragraph" && block.bottomRule) {
        const rule = block.bottomRule;
        if (
          part.id !== "cv" ||
          part.layout.mode !== "sidebar" ||
          block.role !== "heading" ||
          block.flowSurface ||
          block.ruleColor ||
          !/^[0-9A-F]{6}$/.test(rule.color) ||
          ![rule.heightMm, rule.gapMm].every(Number.isFinite) ||
          rule.heightMm < 0.1 ||
          rule.heightMm > 4 ||
          rule.gapMm < 0 ||
          rule.gapMm > 10
        )
          throw Error("DOCX Next invalid wrapped Sidebar heading rule");
      }
      if (block.kind === "paragraph" && block.leadingRule) {
        const side = block.leadingRule;
        if (
          part.id !== "cv" ||
          part.layout.mode !== "classic" ||
          block.role !== "heading" ||
          (block.flowSurface && block.flowSurface.variant !== "rule") ||
          block.bottomRule ||
          block.ruleColor ||
          block.list ||
          !/^[0-9A-F]{6}$/.test(side.color) ||
          ![side.widthMm, side.gapMm].every(Number.isFinite) ||
          side.widthMm < 0.1 ||
          side.widthMm > 4 ||
          side.gapMm < 0 ||
          side.gapMm > 10 ||
          (block.indentMm ?? 0) < side.widthMm + side.gapMm
        )
          throw Error("DOCX Next invalid native heading side rule");
      }
      if (block.kind === "paragraph" && block.flowSurface) {
        const s = block.flowSurface;
        if (
          (s.variant !== undefined &&
            (s.variant !== "rule" ||
              s.paddingXMm !== 0 ||
              s.paddingYMm !== 0 ||
              s.outlineMm !== 0)) ||
          part.id !== "cv" ||
          block.role !== "heading" ||
          block.align !== "left" ||
          block.list ||
          (s.spacingOwner !== undefined &&
            !["previous-block", "origin"].includes(s.spacingOwner)) ||
          (s.spacingOwner !== undefined && block.beforeMm !== 0) ||
          ![s.widthMm, s.rowWidthMm, s.heightMm, s.paddingXMm, s.paddingYMm, s.outlineMm].every(
            Number.isFinite,
          ) ||
          s.widthMm <= 2 * s.paddingXMm ||
          s.rowWidthMm < s.widthMm ||
          s.heightMm <= 2 * s.paddingYMm ||
          Math.min(s.paddingXMm, s.paddingYMm, s.outlineMm) < 0 ||
          s.outlineMm >= s.heightMm ||
          (s.radiusMm !== undefined &&
            (!Number.isFinite(s.radiusMm) || s.radiusMm < 0 || s.radiusMm > s.heightMm / 2)) ||
          [s.fillOpacity, s.outlineOpacity].some(
            (opacity) => opacity !== undefined && (!Number.isFinite(opacity) || opacity < 0 || opacity > 1),
          ) ||
          (s.fillColor !== undefined && !/^[0-9A-F]{6}$/.test(s.fillColor)) ||
          !/^[0-9A-F]{6}$/.test(s.ink) ||
          part.page.margins.left + (block.indentMm ?? 0) < 0 ||
          block.runs.some(
            (r) =>
              (r.style.font !== "Arial" &&
                !(cabinInCv && s.variant === "rule" && r.style.font === "Cabin")) ||
              /[\r\n\t]/.test(r.text),
          )
        )
          throw Error("DOCX Next invalid flowing rubric surface");
        if (
          s.gradientFill &&
          (s.variant || s.outlineMm !== 0 || s.gradientFill.length !== 3 ||
            s.gradientFill[0].offsetPct !== 0 || s.gradientFill[1].offsetPct !== 62 ||
            s.gradientFill[2].offsetPct !== 100 ||
            s.gradientFill.some((stop) => !/^[0-9A-F]{6}$/.test(stop.color)))
        ) throw Error("DOCX Next invalid flowing rubric gradient");
        if (
          s.rule &&
          (![s.rule.gapMm, s.rule.heightMm, s.rule.opacity].every(Number.isFinite) ||
            s.rule.gapMm < 0 ||
            s.rule.heightMm <= 0 ||
            (s.rule.opticalOffsetMm !== undefined &&
              (!Number.isFinite(s.rule.opticalOffsetMm) ||
                Math.abs(s.rule.opticalOffsetMm) > (s.heightMm - s.rule.heightMm) / 2)) ||
            s.rule.opacity < 0 ||
            s.rule.opacity > 1 ||
            !/^[0-9A-F]{6}$/.test(s.rule.color))
        )
          throw Error("DOCX Next invalid flowing rubric rule");
      }
      if (
        block.kind === "paragraph" &&
        ((block.rightIndentMm !== undefined &&
          (!Number.isFinite(block.rightIndentMm) || block.rightIndentMm < 0)) ||
          (block.listIndentMm !== undefined &&
            (!block.list || !Number.isFinite(block.listIndentMm) || block.listIndentMm <= 0)))
      )
        throw Error(`DOCX Next invalid paragraph inset ${block.id}`);
      if (block.kind === "paragraph-frame") {
        if (
          block.wrapMode !== undefined &&
          (block.wrapMode !== "none" || block.surface !== undefined)
        )
          throw Error(`DOCX Next invalid native page frame wrap ${block.id}`);
        const inHeader = part.headerFrames?.includes(
          block as NonNullable<typeof part.headerFrames>[number],
        );
        if (!part.blocks.includes(block) && !inHeader)
          throw new Error(`DOCX Next nested paragraph frame is unsupported ${block.id}`);
        if (
          ![block.xMm, block.yMm, block.widthMm].every(Number.isFinite) ||
          block.widthMm < (inHeader ? 0.2 : 10) ||
          block.xMm < 0 ||
          block.yMm < 0 ||
          block.xMm + block.widthMm > part.page.widthMm ||
          block.yMm >= part.page.heightMm ||
          !block.paragraphs.length ||
          block.paragraphs.some(
            (paragraph) =>
              paragraph.kind !== "paragraph" ||
              (paragraph.indentMm ?? 0) < 0 ||
              (paragraph.indentMm ?? 0) >= block.widthMm - (inHeader ? 0 : 10),
          )
        )
          throw new Error(`DOCX Next invalid paragraph frame ${block.id}`);
        if (block.surface) {
          const s = block.surface;
          if (
            ![s.heightMm, s.radiusMm, s.paddingXMm, s.paddingYMm].every(Number.isFinite) ||
            s.heightMm <= 0 ||
            Math.min(s.radiusMm, s.paddingXMm, s.paddingYMm) < 0 ||
            2 * s.radiusMm > Math.min(block.widthMm, s.heightMm) ||
            2 * s.paddingXMm >= block.widthMm ||
            2 * s.paddingYMm >= s.heightMm ||
            block.yMm + s.heightMm > part.page.heightMm ||
            (s.fillColor !== undefined && !/^[0-9A-F]{6}$/.test(s.fillColor)) ||
            (s.borderColor !== undefined && !/^[0-9A-F]{6}$/.test(s.borderColor)) ||
            (s.borderWidthMm !== undefined &&
              (!Number.isFinite(s.borderWidthMm) ||
                s.borderWidthMm < 0 ||
                s.borderWidthMm >= Math.min(block.widthMm, s.heightMm))) ||
            (!!s.borderWidthMm && !s.borderColor) ||
            (s.verticalAlign !== undefined && !["top", "center"].includes(s.verticalAlign)) ||
            (s.diagnosticShapeFormat !== undefined && s.diagnosticShapeFormat !== "legacy-vml") ||
            block.paragraphs.length !== 1 ||
            block.paragraphs.some(
              (p) =>
                p.beforeMm +
                  p.afterMm +
                  ((p.minimumLineHeightPt ??
                    Math.max(...p.runs.map((r) => r.style.sizePt)) * p.lineHeight) *
                    25.4) /
                    72 >
                s.heightMm - 2 * s.paddingYMm + 1e-7,
            ) ||
            block.paragraphs.some((p) => p.list || p.runs.some((r) => /[\r\n\t]/.test(r.text)))
          )
            throw Error(`DOCX Next invalid native text-shape surface ${block.id}`);
        }
      }
      if (block.kind === "parallel-flow")
        parallelFlowTable(block, part.page.widthMm - margins.left - margins.right);
      if (block.kind === "image-zone")
        imageZoneTable(block, part.page.widthMm - margins.left - margins.right);
      if (
        (block.kind === "table" || block.kind === "image" || block.kind === "image-zone") &&
        block.sourceLayout &&
        (!Object.values(block.sourceLayout).every(Number.isFinite) ||
          block.sourceLayout.widthMm <= 0 ||
          (block.sourceLayout.minimumHeightMm !== undefined &&
            block.sourceLayout.minimumHeightMm < 0))
      )
        throw new Error(`DOCX Next invalid element source geometry ${block.id}`);
      if (block.kind === "decorative-shape") {
        validateDecoration(block);
        decorationPageGeometry(block, part.page);
      }
      if (block.kind === "paragraph") {
        if (
          block.listMarkerStyle &&
          (!block.list ||
            !/^[0-9A-F]{6}$/.test(block.listMarkerStyle.color) ||
            typeof block.listMarkerStyle.bold !== "boolean")
        )
          throw new Error(`DOCX Next invalid list marker style ${block.id}`);
        if (
          block.controlPlacement !== undefined &&
          block.controlPlacement !== "inline" &&
          (block.controlPlacement !== "field-runs" ||
            block.fieldControls !== true ||
            block.role !== "contact" ||
            (!part.header.includes(block) && !part.firstHeader?.includes(block)))
        )
          throw new Error(`DOCX Next invalid paragraph control placement ${block.id}`);
        block.runs.forEach((run) => fontDefinition(run.style.font, cabinInCv));
        if (
          ![block.beforeMm, block.afterMm, block.lineHeight].every(Number.isFinite) ||
          Math.min(block.beforeMm, block.afterMm) < 0 ||
          block.lineHeight <= 0 ||
          (block.fontLineHeightFactor !== undefined &&
            (!Number.isFinite(block.fontLineHeightFactor) ||
              block.fontLineHeightFactor < 1 ||
              block.fontLineHeightFactor > 2 ||
              block.minimumLineHeightPt !== undefined)) ||
          (block.minimumLineHeightPt !== undefined &&
            (!Number.isFinite(block.minimumLineHeightPt) || block.minimumLineHeightPt <= 0)) ||
          (block.indentMm !== undefined &&
            (!Number.isFinite(block.indentMm) ||
              block.indentMm < -margins.left ||
              block.indentMm >= part.page.widthMm - margins.left - margins.right - 10))
        )
          throw new Error(`DOCX Next invalid paragraph geometry ${block.id}`);
        for (const run of block.runs) {
          if (
            (run.style.kerning !== undefined && typeof run.style.kerning !== "boolean") ||
            !Number.isFinite(run.style.sizePt) ||
            run.style.sizePt <= 0 ||
            !/^[0-9A-F]{6}$/.test(run.style.color) ||
            (run.style.backgroundColor !== undefined &&
              !/^[0-9A-F]{6}$/.test(run.style.backgroundColor)) ||
            (run.style.allCaps !== undefined && typeof run.style.allCaps !== "boolean") ||
            (run.style.trackingPt !== undefined &&
              (!Number.isFinite(run.style.trackingPt) ||
                Math.abs(run.style.trackingPt) > run.style.sizePt))
          )
            throw new Error(`DOCX Next invalid typography ${run.id}`);
        }
      }
      if (
        block.kind === "section" &&
        block.contentIndentMm !== undefined &&
        (!Number.isFinite(block.contentIndentMm) ||
          block.contentIndentMm < 0 ||
          block.contentIndentMm >= part.page.widthMm - margins.left - margins.right - 10)
      )
        throw new Error(`DOCX Next invalid section indentation ${block.id}`);
      if (
        block.kind === "rule" &&
        (!/^[0-9A-F]{6}$/.test(block.color) ||
          ![block.lengthMm, block.afterMm].every(Number.isFinite) ||
          block.lengthMm <= 0 ||
          block.afterMm < 0 ||
          (block.strokeWidthMm !== undefined &&
            (!Number.isFinite(block.strokeWidthMm) ||
              Math.round(((block.strokeWidthMm * 72) / 25.4) * 8) < 2 ||
              Math.round(((block.strokeWidthMm * 72) / 25.4) * 8) > 96)) ||
          (block.indentMm !== undefined &&
            (!Number.isFinite(block.indentMm) || Math.abs(block.indentMm) > part.page.widthMm)))
      )
        throw new Error(`DOCX Next invalid rule geometry ${block.id}`);
      if (
        block.kind === "image" &&
        block.align !== undefined &&
        !["left", "center", "right", "justify"].includes(block.align)
      )
        throw new Error(`DOCX Next invalid image alignment ${block.id}`);
      if (
        block.kind === "image" &&
        block.opacity !== undefined &&
        (!Number.isFinite(block.opacity) || block.opacity < 0 || block.opacity > 1)
      )
        throw new Error(`DOCX Next invalid image opacity ${block.id}`);
      if (block.kind === "image" && block.opacity !== undefined && block.opacity !== 1)
        throw new Error(`DOCX Next unsupported image opacity ${block.id}`);
      if (block.kind === "image" && !block.source.trim())
        throw new Error(`DOCX Next missing image source ${block.id}`);
      if (
        block.kind === "image" &&
        block.nativeOwner !== undefined &&
        (!["page-frame", "page-picture"].includes(block.nativeOwner) ||
          part.id !== "cv" ||
          part.layout.mode !== "sidebar" ||
          block.placement !== "free" ||
          block.coordinateOrigin !== "page" ||
          !block.sourceLayout ||
          !block.frame)
      )
        throw Error(`DOCX Next invalid page picture ownership ${block.id}`);
      if (
        block.kind === "image" &&
        block.nativeOwner === "page-picture" &&
        (!part.blocks.includes(block) ||
          block.gapMm !== 0 ||
          (block.wrapMode !== undefined &&
            (block.wrapMode !== "none" ||
              block.id !== "cv.person.photo" ||
              (block.verticalOrigin !== "margin" &&
                (part.layout.side !== "right" || block.xMm < part.page.widthMm / 2)))))
      )
        throw Error(`DOCX Next ordinary picture must be outside cells and controls ${block.id}`);
      if (
        block.kind === "image" &&
        block.verticalOrigin !== undefined &&
        (block.nativeOwner !== "page-picture" ||
          (block.verticalOrigin === "margin"
            ? !block.measuredPageAnchor || block.yMm < part.page.margins.top
            : block.verticalOrigin !== "paragraph" || block.yMm !== 0))
      )
        throw Error(`DOCX Next invalid ordinary picture vertical anchor ${block.id}`);
      if (
        block.kind === "image" &&
        block.measuredPageAnchor !== undefined &&
        (block.measuredPageAnchor !== true ||
          block.nativeOwner !== "page-picture" ||
          block.wrapMode !== "none" ||
          (block.verticalOrigin !== undefined && block.verticalOrigin !== "margin") ||
          block.xMm + block.widthMm > part.page.widthMm ||
          block.yMm + block.widthMm * (block.frame?.heightRatio ?? 1) > part.page.heightMm)
      )
        throw Error(`DOCX Next invalid measured page picture anchor ${block.id}`);
      if (
        block.kind === "image" &&
        block.wrapMode !== undefined &&
        (block.wrapMode !== "none" ||
          block.placement !== "free" ||
          block.coordinateOrigin !== "page" ||
          block.gapMm !== 0)
      )
        throw new Error(`DOCX Next invalid authored page picture wrap ${block.id}`);

      if (
        block.kind === "image" &&
        (![block.widthMm, block.maxHeightMm, block.xMm, block.yMm, block.gapMm].every(
          Number.isFinite,
        ) ||
          block.widthMm <= 0 ||
          (block.rightInsetMm !== undefined &&
            (block.placement !== "right" ||
              !Number.isFinite(block.rightInsetMm) ||
              block.rightInsetMm < 0 ||
              block.rightInsetMm + block.widthMm >
                part.page.widthMm - part.page.margins.left - part.page.margins.right)) ||
          (block.leftInsetMm !== undefined &&
            (block.placement !== "left" ||
              !Number.isFinite(block.leftInsetMm) ||
              block.leftInsetMm < 0 ||
              block.leftInsetMm + block.widthMm >
                part.page.widthMm - part.page.margins.left - part.page.margins.right)) ||
          (block.verticalWrapGapMm !== undefined &&
            (part.id !== "cv" ||
              block.id !== "cv.person.photo" ||
              !["left", "right"].includes(block.placement) ||
              !Number.isFinite(block.verticalWrapGapMm) ||
              block.verticalWrapGapMm < 0 ||
              block.verticalWrapGapMm > block.gapMm)) ||
          (block.contentYOffsetMm !== undefined &&
            (!["left", "right"].includes(block.placement) ||
              !Number.isFinite(block.contentYOffsetMm) ||
              block.contentYOffsetMm < 0 || block.contentYOffsetMm > 30)) ||
          block.maxHeightMm <= 0)
      )
        throw new Error(`DOCX Next invalid image geometry ${block.id}`);
      if (
        block.kind === "table" &&
        block.compactReadingBoundaries !== undefined &&
        ((block.compactReadingBoundaries !== "one-twip" &&
          (block.compactReadingBoundaries !== "half-point" || !block.id.endsWith(".dateRail"))) ||
          part.id !== "cv" ||
          part.layout.mode !== "classic" ||
          block.position ||
          !/^cv\.entry\..+\.(dateRail|languageRow)$/.test(block.id))
      )
        throw Error("DOCX Next invalid compact CV table boundaries");
      if (
        block.kind === "table" &&
        (!block.widths.length ||
          block.widths.some((width) => !Number.isFinite(width) || width <= 0) ||
          (block.columnWidthsMm &&
            (block.columnWidthsMm.length !== block.widths.length ||
              block.columnWidthsMm.some(
                (width) => width !== null && (!Number.isFinite(width) || width <= 0),
              ))) ||
          block.rows.some((row) => row.cells.length !== block.widths.length))
      )
        throw new Error(`DOCX Next invalid table geometry ${block.id}`);
      if (block.kind === "table") {
        if (
          block.firstCellStartParagraph !== undefined &&
          (block.firstCellStartParagraph !== "one-twip" ||
            block.bodyBoundary !== undefined ||
            block.position !== undefined ||
            !block.rows[0]?.cells[0]?.length)
        )
          throw Error(`DOCX Next invalid first cell start paragraph ${block.id}`);
        if (
          block.rows.some(
            (row) =>
              row.minimumHeightMm !== undefined &&
              (!Number.isFinite(row.minimumHeightMm) ||
                row.minimumHeightMm <= 0 ||
                Math.round((row.minimumHeightMm * 1440) / 25.4) < 1 ||
                row.minimumHeightMm > part.page.heightMm - margins.top - margins.bottom),
          )
        )
          throw Error(`DOCX Next invalid table row minimum height ${block.id}`);
        if (
          block.bodyBoundaryLeadByCellMm !== undefined &&
          (block.bodyBoundary !== "section-start" ||
            block.bodyBoundaryLeadMm !== undefined ||
            block.bodyBoundaryLeadByCellMm.length !== block.widths.length ||
            block.bodyBoundaryLeadByCellMm.some(
              (n) =>
                !Number.isFinite(n) ||
                n < 0 ||
                n > part.page.heightMm - margins.top - margins.bottom - 30,
            ))
        )
          throw Error(`DOCX Next invalid cell body boundary lead ${block.id}`);
        if (
          block.afterMm !== undefined &&
          (!Number.isFinite(block.afterMm) ||
            block.afterMm < 0 ||
            block.afterMm > part.page.heightMm ||
            block.position)
        )
          throw Error("DOCX Next invalid table after-spacing");
        if (
          block.columnRounding !== undefined &&
          (block.columnRounding !== "cumulative" ||
            !["paragraph", "section-start"].includes(block.bodyBoundary ?? ""))
        )
          throw new Error(`DOCX Next invalid table column rounding ${block.id}`);
        if (
          block.bodyBoundaryLeadMm !== undefined &&
          (!Number.isFinite(block.bodyBoundaryLeadMm) ||
            block.bodyBoundaryLeadMm < 0 ||
            block.bodyBoundaryLeadMm > part.page.heightMm - margins.top - margins.bottom - 30 ||
            !["paragraph", "section-start"].includes(block.bodyBoundary ?? "") ||
            (block.bodyBoundary === "paragraph" && block.bodyBoundaryKeepNext !== true))
        )
          throw new Error(`DOCX Next invalid table body boundary lead ${block.id}`);
        if (
          block.bodyBoundaryKeepNext !== undefined &&
          (typeof block.bodyBoundaryKeepNext !== "boolean" ||
            (block.bodyBoundary !== "paragraph" &&
              !(block.bodyBoundary === "section-start" && block.bodyBoundaryKeepNext === false)))
        )
          throw new Error(`DOCX Next invalid table body boundary attachment ${block.id}`);
        if (
          block.bodyBoundary !== undefined &&
          (!["paragraph", "section-start"].includes(block.bodyBoundary) ||
            block.position !== undefined ||
            !part.blocks.includes(block))
        )
          throw new Error(`DOCX Next invalid table body boundary ${block.id}`);
        if (
          block.bodyBoundary === "section-start" &&
          (part.id !== "cv" ||
            part.blocks.find(
              (candidate) =>
                candidate.kind !== "decorative-shape" &&
                !(candidate.kind === "image" && candidate.nativeOwner !== undefined),
            ) !== block)
        )
          throw new Error(`DOCX Next section-start table must open the CV ${block.id}`);
        if (
          block.identityCarrier !== undefined &&
          (block.identityCarrier !== "cell-ending" || !block.rows.length)
        )
          throw new Error(`DOCX Next invalid table identity carrier ${block.id}`);
        if (block.position) {
          if (
            block.position.leadingBoundary !== undefined &&
            block.position.leadingBoundary !== "paragraph"
          )
            throw new Error(`DOCX Next invalid floating leading boundary ${block.id}`);
          if (block.position.nextFloatingTableId !== undefined) {
            const index = part.blocks.indexOf(block);
            const following = part.blocks[index + 1];
            if (
              block.position.anchorParagraphId !== undefined ||
              typeof block.position.nextFloatingTableId !== "string" ||
              !block.position.nextFloatingTableId ||
              index < 0 ||
              following?.kind !== "table" ||
              !following.position ||
              following.position.leadingBoundary !== undefined ||
              following.id !== block.position.nextFloatingTableId
            )
              throw new Error(`DOCX Next invalid adjacent floating owner ${block.id}`);
          }
          if (block.position.anchorParagraphId !== undefined) {
            const index = part.blocks.indexOf(block);
            const following = part.blocks[index + 1];
            if (
              typeof block.position.anchorParagraphId !== "string" ||
              !block.position.anchorParagraphId ||
              index < 0 ||
              following?.kind !== "paragraph" ||
              following.id !== block.position.anchorParagraphId
            )
              throw new Error(`DOCX Next invalid floating paragraph anchor ${block.id}`);
          }
          if (!part.blocks.includes(block))
            throw new Error(`DOCX Next nested positioned table is unsupported ${block.id}`);
          if (
            block.widthMm === undefined ||
            (block.indentMm ?? 0) !== 0 ||
            ![block.position.xMm, block.position.yMm].every(Number.isFinite) ||
            block.position.xMm < 0 ||
            block.position.yMm < 0 ||
            block.position.xMm + block.widthMm > part.page.widthMm ||
            block.position.yMm >= part.page.heightMm
          )
            throw new Error(`DOCX Next invalid positioned table ${block.id}`);
        }
        planCellRowSpans(block);
        for (const row of block.rows) {
          if (
            row.cellEndKeepNext !== undefined &&
            (!Array.isArray(row.cellEndKeepNext) ||
              row.cellEndKeepNext.length !== row.cells.length ||
              Array.from(row.cellEndKeepNext).some(
                (flag) => flag !== null && typeof flag !== "boolean",
              ))
          )
            throw new Error(`DOCX Next invalid cell-ending attachment ${block.id}`);
          if (row.cellDecorations && row.cellDecorations.length !== row.cells.length)
            throw new Error(`DOCX Next invalid cell decoration count ${block.id}`);
          row.cellDecorations?.forEach((paint) => {
            if (paint) validateCellDecoration(paint, block.id);
          });
        }
        const box = block.decoration;
        if (
          (block.widthMm !== undefined &&
            (!Number.isFinite(block.widthMm) || block.widthMm < 10)) ||
          (block.indentMm !== undefined &&
            (!Number.isFinite(block.indentMm) ||
              block.indentMm < (block.bodyBoundary === "paragraph" ? -margins.left : 0))) ||
          (box &&
            (!/^[0-9A-F]{6}$/.test(box.fillColor ?? "FFFFFF") ||
              !/^[0-9A-F]{6}$/.test(box.borderColor) ||
              ![box.borderWidthMm, box.paddingXMm, box.paddingYMm].every(Number.isFinite) ||
              Math.min(box.borderWidthMm, box.paddingXMm, box.paddingYMm) < 0 ||
              box.borderWidthMm > 6 ||
              (box.borderSides &&
                (new Set(box.borderSides).size !== box.borderSides.length ||
                  box.borderSides.some(
                    (side) => !["top", "left", "bottom", "right"].includes(side),
                  ))) ||
              box.paddingXMm * 2 >=
                (block.widthMm ?? part.page.widthMm - margins.left - margins.right)))
        )
          throw new Error(`DOCX Next invalid flow box ${block.id}`);
      }
      if (
        block.kind === "column-flow" &&
        (![2, 3].includes(block.count) ||
          !Number.isFinite(block.gapMm) ||
          block.gapMm < 0 ||
          (part.page.widthMm - margins.left - margins.right - (block.count - 1) * block.gapMm) /
            block.count <
            20)
      )
        throw new Error(`DOCX Next invalid column geometry ${block.id}`);
    }
  }
}
