/** html2canvas paints CSS blur as a hard edge. Turn only solid, empty
 * decoration shapes into equivalent SVG images in the disposable clone.
 * The parent keeps clipping, position, opacity and the existing paint order. */
export async function normalizeBlurredPdfMotifs(root: HTMLElement): Promise<void> {
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  const candidates = root.querySelectorAll<HTMLElement>(
    "[data-fresh-cover-field], [data-dossier-sheet-background] > div",
  );
  await Promise.all(
    Array.from(candidates, async (element) => {
      if (element.children.length || element.textContent?.trim()) return;
      const style = view.getComputedStyle(element);
      const match = /^blur\(([\d.]+)px\)$/.exec(style.filter);
      if (
        !match ||
        style.display === "none" ||
        style.backgroundImage !== "none" ||
        !/^rgba?\([\d,.\s%]+\)$/.test(style.backgroundColor)
      )
        return;
      const blur = Number(match[1]);
      const width = Number.parseFloat(style.width);
      const height = Number.parseFloat(style.height);
      if (!(blur > 0 && width > 0 && height > 0) || Math.max(width, height, blur * 6) > 1500)
        return;
      const radii = [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ];
      if (!radii.every((radius) => radius === radii[0])) return;
      const [radiusX, radiusY = radiusX] = radii[0].split(" ");
      const dimension = (value: string, axis: number) =>
        Number.parseFloat(value) * (value.endsWith("%") ? axis / 100 : 1);
      let rx = dimension(radiusX, width);
      let ry = dimension(radiusY, height);
      if (!(Number.isFinite(rx) && Number.isFinite(ry))) return;
      const scale = Math.min(1, rx > 0 ? width / (2 * rx) : 1, ry > 0 ? height / (2 * ry) : 1);
      rx *= scale;
      ry *= scale;
      const pad = Math.ceil(blur * 4);
      const rasterWidth = width + 2 * pad;
      const rasterHeight = height + 2 * pad;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rasterWidth}" height="${rasterHeight}"><defs><filter id="blur" filterUnits="userSpaceOnUse" x="0" y="0" width="${rasterWidth}" height="${rasterHeight}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><rect x="${pad}" y="${pad}" width="${width}" height="${height}" rx="${rx}" ry="${ry}" fill="${style.backgroundColor}" filter="url(#blur)"/></svg>`;
      const image = root.ownerDocument.createElement("img");
      image.alt = "";
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      try {
        await image.decode();
      } catch {
        return; // Keep the original decoration if this browser cannot decode the SVG.
      }
      Object.assign(image.style, {
        position: "absolute",
        left: `-${pad}px`,
        top: `-${pad}px`,
        width: `${rasterWidth}px`,
        height: `${rasterHeight}px`,
        maxWidth: "none",
        maxHeight: "none",
        pointerEvents: "none",
      });
      element.append(image);
      element.style.setProperty("background-color", "transparent", "important");
      element.style.setProperty("filter", "none", "important");
      element.style.setProperty("overflow", "visible", "important");
    }),
  );
}
