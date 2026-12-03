"""Require every real CV PDF, and compare the cropped photo to the Web page."""
from itertools import product
from pathlib import Path
import json
from statistics import median

import fitz
from PIL import Image, ImageChops

OUT = Path("artifacts/cv-layout-fixture-matrix")
TEMPLATES = ("modern", "studio3")
LAYOUTS = ("classic", "masonry", "sidebar-left", "sidebar-right")
COLORS = ((201, 72, 56), (36, 107, 175), (229, 197, 81), (24, 132, 66))


def patch(image, x, y):
    """Median of a small patch avoids individual antialiased pixel outliers."""
    px, py = round(x * (image.width - 1)), round(y * (image.height - 1))
    pixels = [
        image.getpixel((px + dx, py + dy))
        for dx, dy in product(range(-1, 2), repeat=2)
    ]
    return tuple(median(p[channel] for p in pixels) for channel in range(3))


def distance(a, b):
    return max(abs(x - y) for x, y in zip(a, b))


def compare_photo(web, pdf, frame):
    colors_seen = set()
    comparisons = 0
    worst = 0
    for u, v in product((0.25, 0.375, 0.5, 0.625, 0.75), repeat=2):
        x, y, w, h = frame
        point = ((x + u * w) / 210, (y + v * h) / 297)
        source = patch(web, *point)
        color = min(COLORS, key=lambda rgb: distance(rgb, source))
        # Non-photo or boundary pixels don't certify crop fidelity.
        if distance(color, source) > 16:
            continue
        colors_seen.add(color)
        comparisons += 1
        worst = max(worst, distance(source, patch(pdf, *point)))
    return comparisons, len(colors_seen), worst


def main():
    stats = json.loads((OUT / "results.json").read_text())["stats"]
    cases = list(product(TEMPLATES, LAYOUTS, (1, 2)))
    assert stats["expected"] == len(cases)
    assert all(stats[key] == 0 for key in ("unexpected", "skipped", "flaky"))
    rows = []
    for template, layout, pages in cases:
        name = f"{template}-{layout}-{pages}p"
        audit = json.loads((OUT / f"{name}.json").read_text())
        photo = json.loads((OUT / f"{name}-photo.json").read_text())
        assert audit["status"] == "PASS" and not audit["findings"], name
        assert len(audit["web"]) == len(audit["canonical"]) == pages, name
        web = Image.open(OUT / f"{name}-web.png").convert("RGB")
        with fitz.open(OUT / f"{name}.pdf") as doc:
            assert len(doc) == pages, name
            assert all(
                abs(page.rect.width / 72 * 25.4 - 210) <= 0.3
                and abs(page.rect.height / 72 * 25.4 - 297) <= 0.3
                for page in doc
            ), name
            pix = doc[0].get_pixmap(dpi=144)
            pdf = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        count, colors, worst = compare_photo(web, pdf, photo["frameMm"])
        assert count >= 12 and colors >= 3 and worst <= 32, (name, count, colors, worst)
        # Negative control: a PDF with the portrait missing cannot pass.
        missing = Image.new("RGB", pdf.size, "white")
        assert compare_photo(web, missing, photo["frameMm"])[2] > 32, name
        shift = round(photo["frameMm"][2] / 210 * pdf.width * 0.30)
        shifted = ImageChops.offset(pdf, shift, 0)
        assert compare_photo(web, shifted, photo["frameMm"])[2] > 32, name
        rows.append({
            "case": name, "pages": pages, "shape": photo["shape"],
            "colorSamples": count, "distinctColors": colors, "maxRgbDelta": worst,
            "fixtureSha256": audit["fixtureSha256"], "pdfSha256": audit["pdf"]["sha256"],
            "sourceSha": audit["sourceSha"], "sourceDirty": audit["sourceDirty"],
        })
    (OUT / "summary.json").write_text(json.dumps(rows, indent=2) + "\n")
    report = [
        "### Template × CV layout fixture gate",
        "",
        "| Fixture | A4 pages | Photo shape | Colour samples | Max RGB delta |",
        "| --- | ---: | --- | ---: | ---: |",
    ]
    report.extend(
        f'| {r["case"]} | {r["pages"]} | {r["shape"]} | {r["colorSamples"]} | {r["maxRgbDelta"]} |'
        for r in rows
    )
    (OUT / "REPORT.md").write_text("\n".join(report) + "\n")
    print(f"{len(rows)}/{len(cases)} fixture, pagination and PDF crop checks passed.")


if __name__ == "__main__":
    main()
