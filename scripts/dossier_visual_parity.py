#!/usr/bin/env python3
"""Build a visual parity report for the 39 dossier templates.

Each browser batch captures visible Web pages, a real PDF download and the
observed DOCX availability from the same saved fixture. It supplies a DOCX
for regular downloads and configured internal previews, with separate
internal native candidates for missing parts in the full matrix.

The script converts PDF/DOCX to normalized A4 PNGs, computes SSIM for
Web<->PDF, Web<->DOCX and PDF<->DOCX, and emits CSV/Markdown plus visual
contact sheets. Low similarity is reported, not treated as a failure; malformed
or incomplete source packages do fail the run.
"""
from __future__ import annotations

import argparse
from collections import Counter
import csv
import hashlib
import json
import posixpath
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from dataclasses import dataclass
from pathlib import Path
from statistics import mean
from typing import Iterable, TypedDict
from xml.etree import ElementTree
from zipfile import ZipFile

import fitz
import numpy as np
import PIL
import skimage
from PIL import Image, ImageDraw, ImageOps
from skimage.metrics import structural_similarity

from dossier_matrix_observations import section_observations

PAGE_KINDS = ("cover", "letter", "cv")
PAIR_KEYS = ("web_pdf", "web_docx", "pdf_docx")
LAYOUT_KEYS = tuple(f"{key}_layout" for key in PAIR_KEYS)
PAIR_LABELS = {
    "web_pdf": "Web ↔ PDF",
    "web_docx": "Web ↔ DOCX",
    "pdf_docx": "PDF ↔ DOCX",
}
TARGET_SIZE = (794, 1123)
ANALYSIS_SIZE = (265, 375)


@dataclass(frozen=True)
class TemplateCase:
    base: str
    template: str
    label: str
    directory: Path
    input_hash: str
    docx: dict
    native_matrix: dict[str, dict] | None = None

    @property
    def docx_kind(self) -> str | None:
        return next((kind for kind, row in self.docx.items() if row["status"] == "exported"), None)

    @property
    def docx_path(self) -> Path | None:
        kind = self.docx_kind
        return self.directory / self.docx[kind]["file"] if kind else None

    @property
    def docx_pages(self) -> tuple[str, ...]:
        kind = self.docx_kind
        if kind is None:
            return ()
        return ("cv",) if self.docx[kind].get("part") == "cv" else PAGE_KINDS


def run(cmd: list[str], *, timeout: int = 180) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        cmd,
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=timeout,
    )
    if result.returncode != 0:
        raise RuntimeError(f"Command failed ({result.returncode}): {' '.join(cmd)}\n{result.stdout}")
    return result


def require_command(name: str) -> None:
    if shutil.which(name) is None:
        raise RuntimeError(f"Required command not found: {name}")


def verify_docx_source(document: Path, digest: str) -> None:
    if hashlib.sha256(document.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f"DOCX digest mismatch for {document.name}")
    with ZipFile(document) as package:
        if package.testzip() or not {
            "[Content_Types].xml", "word/document.xml", "word/styles.xml",
            "word/_rels/document.xml.rels",
        }.issubset(package.namelist()):
            raise RuntimeError(f"Incomplete DOCX package {document.name}")


def read_native_matrix(item: dict, expected: set[str], directory: Path) -> dict[str, dict] | None:
    if "nativeMatrix" not in item:
        return None
    base = item["base"]
    records = item["nativeMatrix"]
    if not isinstance(records, list):
        raise RuntimeError(f"Invalid native matrix for {base}")
    by_part = {}
    for row in records:
        part = row.get("part")
        file = f"{base}--native-{part}.docx"
        issues = row.get("modelIssues")
        if (
            part not in expected or part in by_part or row.get("file") != file
            or row.get("status") != "exported" or not isinstance(issues, list)
            or not all(isinstance(issue, str) and re.fullmatch(r"[a-z0-9-]+", issue) for issue in issues)
            or len(set(issues)) != len(issues)
        ):
            raise RuntimeError(f"Invalid native matrix part for {base}: {part}")
        verify_docx_source(directory / file, row["sha256"])
        by_part[part] = row
    if set(by_part) != expected:
        raise RuntimeError(f"Missing native matrix parts for {base}: {sorted(expected - set(by_part))}")
    return by_part


def read_gallery_cases(directories: list[Path], sha: str) -> list[TemplateCase]:
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise RuntimeError("Expected a full SHA for visual parity sources")
    cases: list[TemplateCase] = []
    for directory in directories:
        if (directory / "SOURCE_SHA.txt").read_text().strip() != sha:
            raise RuntimeError(f"Source SHA does not match for {directory}")
        expected_docx: set[Path] = set()
        expected_web: set[Path] = set()
        expected_pdf: set[Path] = set()
        records = sorted(directory.glob("*--docx-status.json"))
        if not records:
            raise RuntimeError(f"No DOCX status records in {directory}")
        for path in records:
            item = json.loads(path.read_text())
            base = item["base"]
            if not re.fullmatch(r"\d{2}-[A-Za-z0-9_-]+", base) or path.name != f"{base}--docx-status.json":
                raise RuntimeError(f"Invalid template key in {path}")
            if not re.fullmatch(r"[0-9a-f]{64}", item["inputHash"]):
                raise RuntimeError(f"Missing input hash for {base}")
            docx = item["docx"]
            if set(docx) != {"regular", "preview"}:
                raise RuntimeError(f"Missing or unknown DOCX paths for {base}")
            for kind, empty_status in (("regular", "blocked"), ("preview", "not-configured")):
                row = docx[kind]
                if row["status"] == empty_status:
                    if (
                        any(key in row for key in ("file", "part", "pageCountDiagnostic", "roundtripDiagnostic", "cvPortraitDiagnostic"))
                        or (kind == "regular" and not row.get("reason", "").strip())
                    ):
                        raise RuntimeError(f"Invalid {kind} status for {base}")
                    continue
                file = f"{base}--{kind}.docx"
                if row["status"] != "exported" or row.get("file") != file:
                    raise RuntimeError(f"Unexpected {kind} record for {base}")
                if "part" in row and (kind != "preview" or row["part"] != "cv"):
                    raise RuntimeError(f"Unexpected {kind} DOCX scope for {base}")
                if "pageCountDiagnostic" in row and (
                    kind != "preview" or row["pageCountDiagnostic"] is not True or "part" in row
                ):
                    raise RuntimeError(f"Unexpected {kind} pagination diagnostic for {base}")
                if "roundtripDiagnostic" in row and (
                    kind != "preview" or row["roundtripDiagnostic"] is not True or "part" in row
                ):
                    raise RuntimeError(f"Unexpected {kind} roundtrip diagnostic for {base}")
                if "cvPortraitDiagnostic" in row and (
                    kind != "preview" or row["cvPortraitDiagnostic"] is not True
                    or row.get("pageCountDiagnostic") is not True
                ):
                    raise RuntimeError(f"Unexpected {kind} portrait diagnostic for {base}")
                document = directory / file
                verify_docx_source(document, row["sha256"])
                expected_docx.add(document)
            if all(row["status"] == "exported" for row in docx.values()):
                raise RuntimeError(f"Multiple comparison sources for {base}")
            expected_pdf.add(directory / f"{base}.pdf")
            expected_web.update(directory / f"{base}--{kind}.png" for kind in PAGE_KINDS)
            case = TemplateCase(base, item["template"], item["label"], directory, item["inputHash"], docx)
            matrix = read_native_matrix(item, set(PAGE_KINDS) - set(case.docx_pages), directory)
            expected_docx.update(directory / row["file"] for row in (matrix or {}).values())
            cases.append(TemplateCase(base, item["template"], item["label"], directory, item["inputHash"], docx, matrix))
        for pattern, expected in (("*.docx", expected_docx), ("*.pdf", expected_pdf), ("*.png", expected_web)):
            if set(directory.glob(pattern)) != expected:
                raise RuntimeError(f"Unexpected or missing {pattern} sources in {directory}")
    if len(cases) != 39:
        raise RuntimeError(f"Expected 39 template status records, found {len(cases)}")
    if (
        {case.base[:2] for case in cases} != {f"{i:02d}" for i in range(1, 40)}
        or len({case.template for case in cases}) != 39
    ):
        raise RuntimeError("Gallery contains duplicate or missing template keys")
    if any(case.native_matrix is not None for case in cases) and any(case.native_matrix is None for case in cases):
        raise RuntimeError("Native matrix capture is missing for one or more cases")
    return sorted(cases, key=lambda case: case.base)


def save_normalized_rgb(rgb: Image.Image, target: Path) -> None:
    # All three renderers are A4. Fit defensively without cropping so a bad
    # page geometry remains visible instead of being hidden by normalization.
    fitted = ImageOps.contain(rgb, TARGET_SIZE, method=Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", TARGET_SIZE, "white")
    x = (TARGET_SIZE[0] - fitted.width) // 2
    y = (TARGET_SIZE[1] - fitted.height) // 2
    canvas.paste(fitted, (x, y))
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(target, "PNG", compress_level=1)


def normalize_image(source: Path, target: Path) -> None:
    with Image.open(source) as image:
        save_normalized_rgb(image.convert("RGB"), target)


def rasterize_pdf(
    pdf: Path, out_dir: Path, base: str, page_kinds: tuple[str, ...] = PAGE_KINDS,
) -> dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    document = fitz.open(pdf)
    try:
        if document.page_count != len(page_kinds):
            raise RuntimeError(
                f"{pdf.name}: expected {len(page_kinds)} PDF pages, found {document.page_count}"
            )

        result: dict[str, Path] = {}
        scale = 96.0 / 72.0
        matrix = fitz.Matrix(scale, scale)
        for page_number, kind in enumerate(page_kinds):
            page = document.load_page(page_number)
            pix = page.get_pixmap(matrix=matrix, alpha=False)
            target = out_dir / f"{base}--{kind}.png"
            rgb = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            save_normalized_rgb(rgb, target)
            result[kind] = target
        return result
    finally:
        document.close()

class DocxPaginationDiagnostic(TypedDict):
    expected_pages: int
    actual_pages: int
    raster_names: list[str]


def rasterize_case_docx(
    case: TemplateCase, pdf: Path, out_dir: Path, diagnostic_dir: Path,
) -> tuple[dict[str, Path], DocxPaginationDiagnostic | None]:
    with fitz.open(pdf) as document:
        actual = document.page_count
    expected = len(case.docx_pages)
    diagnostic = (
        case.docx_kind == "preview"
        and case.docx_pages == PAGE_KINDS
        and case.docx["preview"].get("pageCountDiagnostic") is True
    )
    if diagnostic and actual > expected:
        # An additional Writer page invalidates index-based alignment. Keep all
        # visible native output as evidence without calling any page a match.
        labels = tuple(f"page-{number:02d}" for number in range(1, actual + 1))
        raw = rasterize_pdf(pdf, diagnostic_dir, case.base, labels)
        return {}, {
            "expected_pages": expected,
            "actual_pages": actual,
            "raster_names": [path.name for path in raw.values()],
        }
    # Regular, CV-only, non-diagnostic, and missing-page cases remain strict.
    return rasterize_pdf(pdf, out_dir, case.base, case.docx_pages), None


def convert_all_docx_to_pdf(
    cases: list[TemplateCase], out_dir: Path, libreofficekit: Path | None = None,
) -> dict[str, Path]:
    files = {case.base: path for case in cases if (path := case.docx_path) is not None}
    files.update({
        f"{case.base}--{part}": case.directory / record["file"]
        for case in cases for part, record in (case.native_matrix or {}).items()
    })
    if not files:
        return {}
    if libreofficekit is None:
        require_command("libreoffice")
    out_dir.mkdir(parents=True, exist_ok=True)
    for path in files.values():
        (out_dir / f"{path.stem}.pdf").unlink(missing_ok=True)

    with TemporaryDirectory(prefix="cvcc-parity-") as profile:
        if libreofficekit is None:
            run(
                [
                    "libreoffice",
                    "--headless",
                    "--nologo",
                    "--nodefault",
                    "--nolockcheck",
                    "--nofirststartwizard",
                    f"-env:UserInstallation={Path(profile).as_uri()}",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    str(out_dir),
                    *[str(path) for path in files.values()],
                ],
                timeout=600,
            )
        else:
            for index, source in enumerate(files.values()):
                run(
                    [
                        str(libreofficekit),
                        (Path(profile) / str(index)).as_uri(),
                        source.resolve().as_uri(),
                        (out_dir / f"{source.stem}.pdf").resolve().as_uri(),
                        "pdf",
                    ],
                    timeout=180,
                )

    result: dict[str, Path] = {}
    for base, source in files.items():
        pdf = out_dir / f"{source.stem}.pdf"
        if not pdf.is_file() or pdf.stat().st_size < 1000:
            raise RuntimeError(f"LibreOffice did not create a usable PDF for {source.name}")
        result[base] = pdf
    return result


def docx_story_tags(path: Path) -> dict[str, Counter[str]]:
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    rel_ns = "{http://schemas.openxmlformats.org/package/2006/relationships}"
    rel_types = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
    roots = {"header": f"{w}hdr", "footer": f"{w}ftr"}

    def tags(root: ElementTree.Element) -> Counter[str]:
        return Counter(element.attrib[f"{w}val"] for element in root.findall(f".//{w}sdtPr/{w}tag"))

    result: dict[str, Counter[str]] = {key: Counter() for key in ("body", "header", "footer")}
    with ZipFile(path) as archive:
        result["body"] = tags(ElementTree.fromstring(archive.read("word/document.xml")))
        rel_path = "word/_rels/document.xml.rels"
        if rel_path not in archive.namelist():
            return result
        relations = ElementTree.fromstring(archive.read(rel_path))
        seen: set[tuple[str, str]] = set()
        for rel in relations.findall(f"{rel_ns}Relationship"):
            rel_type = rel.attrib.get("Type", "")
            kind = rel_type.removeprefix(rel_types)
            if not rel_type.startswith(rel_types) or kind not in roots:
                continue
            target = rel.attrib["Target"]
            package_path = posixpath.normpath(
                target.lstrip("/") if target.startswith("/") else posixpath.join("word", target)
            )
            if rel.attrib.get("TargetMode", "Internal") != "Internal" or not package_path.startswith("word/"):
                raise ValueError(f"Unusable {kind} relationship in {path.name}")
            if (kind, package_path) in seen:
                continue
            seen.add((kind, package_path))
            root = ElementTree.fromstring(archive.read(package_path))
            if root.tag != roots[kind]:
                raise ValueError(f"Unexpected {kind} story root in {path.name}")
            result[kind].update(tags(root))
    return result


def normalize_pdf_text(text: str) -> str:
    # Writer's native list glyph can be extracted as U+F0B7, with or without
    # a following space. Normalize only leading bullet markers, not word gaps.
    bullets = re.sub(r"(?m)^([ \t]*)[•\uf0b7][ \t]*", r"\1• ", text)
    return " ".join(bullets.split())


def preview_roundtrip_result(
    source: Path, saved: Path, initial_pdf: Path, reopened_pdf: Path,
) -> dict[str, object]:
    initial, after_save = docx_story_tags(source), docx_story_tags(saved)
    initial_body, saved_body = initial["body"], after_save["body"]
    initial_header, saved_header = initial["header"], after_save["header"]
    initial_footer, saved_footer = initial["footer"], after_save["footer"]

    def visible_pages(path: Path) -> list[str]:
        with fitz.open(path) as document:
            return [normalize_pdf_text(page.get_text()) for page in document]

    before, reopened = visible_pages(initial_pdf), visible_pages(reopened_pdf)
    same_pages = bool(before) and len(before) == len(reopened) and all(before)
    same_tags = bool(initial_body) and initial_body == saved_body
    same_header = initial_header == saved_header
    # Writer can materialize an inherited first-page footer into its own story.
    # Keep existing identities and multiplicity; allow extra copies, not new IDs.
    retained_footer = initial_footer.keys() == saved_footer.keys() and not (initial_footer - saved_footer)
    same_text = same_pages and before == reopened
    return {
        "pass": same_pages and same_tags and same_header and retained_footer and same_text,
        "pages_before": len(before),
        "pages_after": len(reopened),
        "tags_before": sum(initial_body.values()),
        "tags_after": sum(saved_body.values()),
        "same_tags": same_tags,
        "header_tags_before": sum(initial_header.values()),
        "header_tags_after": sum(saved_header.values()),
        "same_header_tags": same_header,
        "footer_tags_before": sum(initial_footer.values()),
        "footer_tags_after": sum(saved_footer.values()),
        "retained_footer_tags": retained_footer,
        "same_visible_text": same_text,
    }


def native_portrait_extent_pt(source: Path) -> tuple[float, float]:
    wp = "{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}"
    with ZipFile(source) as archive:
        root = ElementTree.fromstring(archive.read("word/document.xml"))
    extents = [
        figure.find(f"{wp}extent")
        for kind in ("anchor", "inline")
        for figure in root.iter(f"{wp}{kind}")
        if (properties := figure.find(f"{wp}docPr")) is not None
        and properties.get("name") == "cv.person.photo"
    ]
    if len(extents) != 1 or extents[0] is None:
        raise ValueError("Expected exactly one named native CV portrait")
    return (int(extents[0].attrib["cx"]) / 12700, int(extents[0].attrib["cy"]) / 12700)


def preview_portrait_result(source: Path, initial_pdf: Path, reopened_pdf: Path) -> dict[str, object]:
    size = native_portrait_extent_pt(source)
    geometry_tolerance = 0.25  # points, accommodating native rounding without hiding a real shift
    extent_tolerance = 0.8

    def inspect(path: Path):
        with fitz.open(path) as document:
            cv_page_index = PAGE_KINDS.index("cv")
            if len(document) <= cv_page_index:
                return None
            page = document[cv_page_index]
            candidates = []
            for info in page.get_image_info(xrefs=True):
                rect = fitz.Rect(info["bbox"])
                if (
                    abs(rect.width - size[0]) <= extent_tolerance
                    and abs(rect.height - size[1]) <= extent_tolerance
                ):
                    candidates.append((info, rect))
            if len(candidates) != 1:
                return None
            info, rect = candidates[0]
            if not page.rect.contains(rect):
                return None
            mask_refs = {image[0]: image[1] for image in page.get_images(full=True)}
            mask = mask_refs.get(info["xref"])
            identity = info["digest"], fitz.Pixmap(document, mask).digest if mask else None
            overlap = sum(
                (fitz.Rect(word[:4]) & rect).get_area() > 0.1
                for word in page.get_text("words")
            )
            return rect, identity, overlap

    before, after = inspect(initial_pdf), inspect(reopened_pdf)
    if before is None or after is None:
        return {"pass": False, "error": "Could not identify one full portrait on the first CV page"}
    rect_a, asset_a, overlap_a = before
    rect_b, asset_b, overlap_b = after
    delta = max(abs(a - b) for a, b in zip(rect_a, rect_b, strict=True))
    same_asset = asset_a == asset_b
    return {
        "pass": same_asset and delta <= geometry_tolerance and overlap_a == overlap_b == 0,
        "same_cropped_image_and_mask": same_asset,
        "max_position_delta_pt": round(delta, 3),
        "overlapping_text_boxes_before": overlap_a,
        "overlapping_text_boxes_after": overlap_b,
    }


def verify_diagnostic_roundtrips(
    cases: list[TemplateCase], initial: dict[str, Path], libreofficekit: Path,
) -> dict[str, dict[str, object]]:
    candidates = {}
    for case in cases:
        source = case.docx_path
        if source and case.docx_kind == "preview" and any(
            case.docx["preview"].get(flag) is True
            for flag in ("pageCountDiagnostic", "roundtripDiagnostic")
        ):
            candidates[case.base] = (source, case.docx["preview"].get("cvPortraitDiagnostic") is True)
        for part, record in (case.native_matrix or {}).items():
            candidates[f"{case.base}--{part}"] = (case.directory / record["file"], False)
    results = {}
    with TemporaryDirectory(prefix="cvcc-preview-roundtrip-") as temp:
        root = Path(temp)
        for key, (source, verify_portrait) in candidates.items():
            saved = root / f"{key}--saved.docx"
            reopened = root / f"{key}--reopened.pdf"
            for path, output, mode in ((source, saved, "docx"), (saved, reopened, "pdf")):
                run(
                    [
                        str(libreofficekit),
                        (root / f"{key}--{mode}-profile").as_uri(),
                        path.resolve().as_uri(),
                        output.as_uri(),
                        mode,
                    ],
                    timeout=180,
                )
            result = preview_roundtrip_result(source, saved, initial[key], reopened)
            if verify_portrait:
                portrait = preview_portrait_result(source, initial[key], reopened)
                result["cv_portrait"] = portrait
                result["pass"] = bool(result["pass"] and portrait["pass"])
            results[key] = result
    return results


def analysis_arrays(path: Path) -> tuple[np.ndarray, np.ndarray]:
    with Image.open(path) as image:
        if image.size != TARGET_SIZE:
            raise RuntimeError(f"Unexpected normalized size for {path}: {image.size}")
        rgb_image = image.convert("RGB").resize(ANALYSIS_SIZE, Image.Resampling.LANCZOS)
        rgb = np.asarray(rgb_image, dtype=np.uint8)
        gray = np.asarray(rgb_image.convert("L"), dtype=np.uint8)
        return rgb, gray


def pair_scores(web: Path, pdf: Path, docx: Path | None) -> dict[str, float]:
    web_rgb, web_gray = analysis_arrays(web)
    pdf_rgb, pdf_gray = analysis_arrays(pdf)

    def rgb_ssim(a: np.ndarray, b: np.ndarray) -> float:
        return float(structural_similarity(a, b, data_range=255, channel_axis=2))

    def layout_ssim(a: np.ndarray, b: np.ndarray) -> float:
        return float(structural_similarity(a, b, data_range=255))

    scores = {
        "web_pdf": rgb_ssim(web_rgb, pdf_rgb),
        "web_pdf_layout": layout_ssim(web_gray, pdf_gray),
    }
    if docx:
        docx_rgb, docx_gray = analysis_arrays(docx)
        scores.update(
            web_docx=rgb_ssim(web_rgb, docx_rgb),
            pdf_docx=rgb_ssim(pdf_rgb, docx_rgb),
            web_docx_layout=layout_ssim(web_gray, docx_gray),
            pdf_docx_layout=layout_ssim(pdf_gray, docx_gray),
        )
    return scores


def assert_no_exact_duplicate_images(
    source: str,
    rows: list[dict[str, object]],
    image_lookup: dict[tuple[str, str, str], Path],
) -> None:
    by_digest: dict[tuple[str, str], list[str]] = {}
    for row in rows:
        base = str(row["base"])
        page = str(row["page"])
        path = image_lookup.get((base, page, source))
        if path is None:
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        by_digest.setdefault((page, digest), []).append(base)
    duplicates = [
        [f"{base}:{page}" for base in bases]
        for (page, _digest), bases in by_digest.items()
        if len(bases) > 1
    ]
    if duplicates:
        detail = "; ".join(", ".join(items) for items in duplicates[:8])
        raise RuntimeError(
            f"{source} contains exact duplicate normalized pages across distinct gallery cases: {detail}"
        )


def renderer_versions(libreofficekit: Path | None = None) -> list[str]:
    if libreofficekit is None:
        libreoffice = run(["libreoffice", "--version"], timeout=30).stdout.strip()
    else:
        with TemporaryDirectory(prefix="cvcc-parity-version-") as profile:
            output = run(
                [str(libreofficekit), "--version", Path(profile).as_uri()], timeout=30,
            ).stdout.strip()
        try:
            version = json.loads(output.splitlines()[-1])
            if version["ProductName"] != "LibreOffice":
                raise ValueError("Unexpected renderer product")
            libreoffice = (
                f'LibreOfficeKit {version["ProductVersion"]}{version["ProductExtension"]}'
                f' ({version["BuildId"]})'
            )
        except (IndexError, KeyError, TypeError, ValueError) as error:
            raise RuntimeError("Unrecognised LibreOfficeKit version response") from error
    return [
        f"Python {sys.version.split()[0]}",
        libreoffice,
        f"PyMuPDF {fitz.VersionBind}",
        f"Pillow {PIL.__version__}",
        f"NumPy {np.__version__}",
        f"scikit-image {skimage.__version__}",
    ]

def resize_for_sheet(path: Path, width: int) -> Image.Image:
    with Image.open(path) as image:
        rgb = image.convert("RGB")
        height = round(rgb.height * width / rgb.width)
        return rgb.resize((width, height), Image.Resampling.LANCZOS)


def create_template_sheet(case: TemplateCase, rows: list[dict[str, object]], image_map: dict[str, dict[str, Path]], target: Path) -> None:
    thumb_w = 340
    thumb_h = round(TARGET_SIZE[1] * thumb_w / TARGET_SIZE[0])
    margin = 18
    title_h = 42
    row_caption_h = 38
    col_gap = 14
    row_gap = 18
    width = margin * 2 + thumb_w * 3 + col_gap * 2
    content_top = title_h + margin + 20
    height = content_top + 3 * (row_caption_h + thumb_h) + 2 * row_gap + margin
    sheet = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(sheet)
    draw.text((margin, 12), f"{case.base} — {case.label}   |   Web / PDF / DOCX", fill="black")
    docx_label = {
        "regular": "DOCX / LibreOffice (regular)",
        "preview": "DOCX / LibreOffice (internal preview)",
        None: "DOCX unavailable",
    }[case.docx_kind]
    if case.native_matrix:
        docx_label = "DOCX / LibreOffice (internal matrix or preview)"
    elif case.docx_pages == ("cv",):
        docx_label = "DOCX / LibreOffice (CV preview)"
    for col, label in enumerate(("WEB (visible site)", "PDF", docx_label)):
        x = margin + col * (thumb_w + col_gap)
        draw.text((x, title_h), label, fill="black")
    row_lookup = {str(row["page"]): row for row in rows}
    y = content_top
    for kind in PAGE_KINDS:
        row = row_lookup[kind]
        draw.text(
            (margin, y),
            (
                f"{kind.upper()}  Web↔PDF {format_score(row.get('web_pdf'))}   "
                f"Web↔DOCX {format_score(row.get('web_docx'))}   "
                f"PDF↔DOCX {format_score(row.get('pdf_docx'))}"
            ),
            fill="black",
        )
        if (row.get("native_pages") or 0) > 1:
            draw.text((margin, y + 17), f"First view only; Writer rendered {row['native_pages']} pages.", fill="black")
        y += row_caption_h
        for col, source in enumerate(("web", "pdf", "docx")):
            if path := image_map.get(source, {}).get(kind):
                thumb = resize_for_sheet(path, thumb_w)
                x = margin + col * (thumb_w + col_gap)
                sheet.paste(thumb, (x, y))
        y += thumb_h + row_gap
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target, "JPEG", quality=84, optimize=True)


def create_worst_sheet(rows: list[dict[str, object]], pair: str, image_lookup: dict[tuple[str, str, str], Path], target: Path, count: int = 12) -> None:
    worst = sorted((row for row in rows if pair in row), key=lambda row: float(row[pair]))[:count]
    if not worst:
        return
    left, right = pair.split("_")
    thumb_w = 210
    thumb_h = round(TARGET_SIZE[1] * thumb_w / TARGET_SIZE[0])
    cell_w = thumb_w * 2 + 28
    cell_h = thumb_h + 54
    cols = 3
    rows_count = (len(worst) + cols - 1) // cols
    canvas = Image.new("RGB", (cell_w * cols, cell_h * rows_count), "white")
    draw = ImageDraw.Draw(canvas)
    for index, row in enumerate(worst):
        x0 = (index % cols) * cell_w
        y0 = (index // cols) * cell_h
        base = str(row["base"])
        page = str(row["page"])
        source = f" ({row['docx_source']})" if "docx" in pair else ""
        draw.text(
            (x0 + 6, y0 + 4),
            f"{base} {page}  {PAIR_LABELS[pair]}{source} {row[pair]:.3f}",
            fill="black",
        )
        a = resize_for_sheet(image_lookup[(base, page, left)], thumb_w)
        b = resize_for_sheet(image_lookup[(base, page, right)], thumb_w)
        canvas.paste(a, (x0 + 6, y0 + 30))
        canvas.paste(b, (x0 + 16 + thumb_w, y0 + 30))
    target.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(target, "JPEG", quality=84, optimize=True)


def format_score(value: object) -> str:
    return "—" if value is None else f"{float(value):.3f}"


def average(rows: Iterable[dict[str, object]], key: str) -> str:
    values = [float(row[key]) for row in rows if key in row]
    return format_score(mean(values) if values else None)


def native_part_view(path: Path, out: Path, overflow_dir: Path, base: str, part: str):
    """Show the identified first section page; never score it as aligned if it overflows."""
    with fitz.open(path) as pdf:
        count = pdf.page_count
    if count == 1:
        return rasterize_pdf(path, out, base, (part,))[part], None
    labels = tuple(f"{part}-page-{index:02d}" for index in range(1, count + 1))
    evidence = rasterize_pdf(path, overflow_dir, base, labels)
    return evidence[labels[0]], {
        "expected_pages": 1, "actual_pages": count,
        "raster_names": [image.name for image in evidence.values()],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch-dir", type=Path, nargs="+", required=True)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--require-native-matrix", action="store_true")
    parser.add_argument(
        "--require-short-pagination", action="store_true",
        help="Fail after retaining evidence if any short reference gains a Writer page.",
    )
    parser.add_argument(
        "--libreofficekit", type=lambda value: Path(value).resolve(),
        help="Use an explicit LibreOfficeKit adapter instead of the system libreoffice CLI.",
    )
    parser.add_argument(
        "--verify-diagnostic-roundtrips", action="store_true",
        help="Save/reopen flagged previews and standalone native matrix candidates; requires --libreofficekit.",
    )
    args = parser.parse_args()
    if args.require_short_pagination and not args.require_native_matrix:
        parser.error("--require-short-pagination requires --require-native-matrix")
    if args.verify_diagnostic_roundtrips and args.libreofficekit is None:
        parser.error("--verify-diagnostic-roundtrips requires --libreofficekit")

    cases = read_gallery_cases(args.batch_dir, args.sha)
    if args.require_native_matrix and not all(case.native_matrix is not None for case in cases):
        raise RuntimeError("Complete native matrix source capture is required")
    versions = renderer_versions(args.libreofficekit)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    normalized = args.out_dir / "normalized"
    pdf_png_dir = normalized / "pdf"
    docx_png_dir = normalized / "docx"
    web_png_dir = normalized / "web"
    docx_pdf_dir = args.out_dir / "docx-pdf"

    rows: list[dict[str, object]] = []
    pagination_diagnostics: dict[str, DocxPaginationDiagnostic] = {}
    native_overflows: dict[str, DocxPaginationDiagnostic] = {}
    observations: dict[str, dict] = {}
    image_lookup: dict[tuple[str, str, str], Path] = {}

    docx_pdfs = convert_all_docx_to_pdf(cases, docx_pdf_dir, args.libreofficekit)
    print(f"Converted {len(docx_pdfs)} DOCX files through LibreOffice.", flush=True)
    roundtrips = (
        verify_diagnostic_roundtrips(cases, docx_pdfs, args.libreofficekit)
        if args.verify_diagnostic_roundtrips else {}
    )

    for index, case in enumerate(cases, start=1):
        print(f"[{index:02d}/39] {case.base} {case.label}", flush=True)
        pdf_pages = rasterize_pdf(case.directory / f"{case.base}.pdf", pdf_png_dir, case.base)
        docx_pages: dict[str, Path] = {}
        if case.base in docx_pdfs:
            docx_pages, diagnostic = rasterize_case_docx(
                case, docx_pdfs[case.base], docx_png_dir, args.out_dir / "pagination-diagnostics",
            )
            if diagnostic:
                pagination_diagnostics[case.base] = diagnostic

        template_images: dict[str, dict[str, Path]] = {"web": {}, "pdf": pdf_pages}
        for part in case.native_matrix or {}:
            key = f"{case.base}--{part}"
            docx_pages[part], overflow = native_part_view(
                docx_pdfs[key], docx_png_dir, args.out_dir / "pagination-diagnostics", case.base, part,
            )
            if overflow:
                native_overflows[key] = overflow
        if docx_pages:
            template_images["docx"] = docx_pages
        template_rows: list[dict[str, object]] = []
        for kind in PAGE_KINDS:
            source_web = case.directory / f"{case.base}--{kind}.png"
            normalized_web = web_png_dir / f"{case.base}--{kind}.png"
            normalize_image(source_web, normalized_web)
            template_images["web"][kind] = normalized_web

            native = (case.native_matrix or {}).get(kind)
            overflow = native_overflows.get(f"{case.base}--{kind}")
            scores = pair_scores(normalized_web, pdf_pages[kind], None if overflow else docx_pages.get(kind))
            row = {
                "base": case.base,
                "label": case.label,
                "page": kind,
                "docx_source": "native-matrix" if native else (case.docx_kind if kind in docx_pages else "unavailable"),
                "native_pages": overflow["actual_pages"] if overflow else (1 if kind in docx_pages else None),
                **scores,
            }
            if case.native_matrix is not None and kind in docx_pages:
                writer_key = f"{case.base}--{kind}" if native else case.base
                writer_page = 0 if native else case.docx_pages.index(kind)
                observations[f"{case.base}--{kind}"] = section_observations(
                    case.directory / f"{case.base}.json", kind, PAGE_KINDS.index(kind),
                    {"web": normalized_web, "pdf": pdf_pages[kind], "docx": docx_pages[kind]},
                    case.directory / f"{case.base}.pdf", docx_pdfs[writer_key], writer_page,
                    aligned=not bool(overflow),
                )
            rows.append(row)
            template_rows.append(row)
            for source, pages in template_images.items():
                if kind in pages:
                    image_lookup[(case.base, kind, source)] = pages[kind]

        create_template_sheet(
            case,
            template_rows,
            template_images,
            args.out_dir / "templates" / f"{case.base}.jpg",
        )

    if args.require_native_matrix and len(observations) != 117:
        raise RuntimeError(f"Expected 117 identifiable section comparisons, found {len(observations)}")
    if len(rows) != 117:
        raise RuntimeError(f"Expected 117 parity rows, found {len(rows)}")

    # Exact duplicate page images are a source-integrity failure, not merely a
    # low-similarity observation. This specifically guards against gallery state
    # races that can silently capture a previous template under a new filename.
    for source in ("web", "pdf", "docx"):
        audited = [row for row in rows if row["docx_source"] != "native-matrix"] if source == "docx" else rows
        assert_no_exact_duplicate_images(source, audited, image_lookup)

    fields = ["base", "label", "page", "docx_source", "native_pages", *PAIR_KEYS, *LAYOUT_KEYS]
    with (args.out_dir / "metrics.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({
                **row,
                **{key: f"{float(row[key]):.6f}" for key in (*PAIR_KEYS, *LAYOUT_KEYS) if key in row},
            })

    for pair in PAIR_KEYS:
        create_worst_sheet(rows, pair, image_lookup, args.out_dir / f"worst-{pair.replace('_', '-vs-')}.jpg")

    counts = {
        "templates": len(cases),
        "regular_docx_exports": sum(case.docx_kind == "regular" for case in cases),
        "regular_docx_blocked": sum(case.docx["regular"]["status"] == "blocked" for case in cases),
        "preview_docx_exports": sum(case.docx_kind == "preview" for case in cases),
        "cv_only_previews": sum(case.docx_pages == ("cv",) for case in cases),
        "web_pdf_pairs": len(rows),
        "pages_with_docx": sum(row["docx_source"] != "unavailable" for row in rows),
        "docx_aligned_sections": sum("web_docx" in row for row in rows),
        "native_matrix_sections": sum(row["docx_source"] == "native-matrix" for row in rows),
        "native_matrix_overflows": len(native_overflows),
        "docx_pagination_diagnostics": len(pagination_diagnostics),
        "docx_diagnostic_pages": sum(record["actual_pages"] for record in pagination_diagnostics.values()),
    }
    report = {
        "source_sha": args.sha,
        "docx_coverage": "complete" if counts["pages_with_docx"] == len(rows) else "partial",
        "counts": counts,
        "renderer_versions": versions,
        "docx_pagination_diagnostics": pagination_diagnostics,
        "native_matrix_overflows": native_overflows,
        "section_observations": observations,
        "desktop_word": "not-run",
        "verdicts": {
            "web_pdf_coverage": "PASS",
            "docx_audit_coverage": "PASS" if len(observations) == 117 else "PARTIAL",
            "docx_render_equivalence": "PARTIAL" if len(observations) == 117 else "NOT-ASSESSED",
            "desktop_word_equivalence": "NOT-RUN",
        },
        "docx_diagnostic_roundtrips": roundtrips,
        "templates": [
            {
                "base": case.base, "template": case.template, "label": case.label,
                "input_hash": case.input_hash, "docx": case.docx, "native_matrix": case.native_matrix,
            }
            for case in cases
        ],
        "pages": rows,
    }
    (args.out_dir / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )
    summary_lines = [
        "# Dossier Visual Parity x39",
        "",
        f"Source: `{args.sha}`",
        f"Audit verdicts: {report['verdicts']}.",
        f"DOCX comparison coverage: **{report['docx_coverage'].upper()}**.",
        "",
        f"- Web/PDF: **{counts['web_pdf_pairs']} page pairs**.",
        f"- Regular DOCX: **{counts['regular_docx_exports']} exported**, **{counts['regular_docx_blocked']} expected blocks**.",
        f"- Internal DOCX previews: **{counts['preview_docx_exports']} exported**, "
        f"{counts['cv_only_previews']} CV-only.",
        f"- DOCX sections with LibreOffice evidence: **{counts['pages_with_docx']}**; "
        f"**{counts['docx_aligned_sections']}** one-page pairs.",
        f"- Internal standalone candidates: **{counts['native_matrix_sections']}**; "
        f"**{counts['native_matrix_overflows']}** with extra pages and no one-to-one score.",
        f"- Extra-page diagnostics: **{counts['docx_pagination_diagnostics']} previews**, "
        f"{counts['docx_diagnostic_pages']} rendered pages without one-to-one scores in `pagination-diagnostics/`.",
        "",
        "Each comparison uses the same saved input within a template. Modern and Brief use Sans.",
        "Blank scores indicate unavailable or non-alignable output. SSIM is raster similarity, not release approval.",
        "Internal previews and LibreOffice renders carry no desktop Word acceptance.",
        "",
        "## Renderer versions",
        "",
        *[f"- {version}" for version in versions],
        "",
        "## Mean RGB visual SSIM",
        "",
        "| Coverage | Web ↔ PDF | Web ↔ DOCX | PDF ↔ DOCX |",
        "| --- | ---: | ---: | ---: |",
        f"| All Web/PDF pages | {average(rows, 'web_pdf')} | — | — |",
    ]
    for kind in ("regular", "preview", "native-matrix"):
        group = [row for row in rows if row["docx_source"] == kind]
        summary_lines.append(f"| DOCX {kind} | {' | '.join(average(group, key) for key in PAIR_KEYS)} |")

    summary_lines += [
        "", "## Per-template mean RGB visual SSIM", "",
        "| Template | Regular DOCX | Internal preview | Web ↔ PDF | Web ↔ DOCX | PDF ↔ DOCX |",
        "| --- | --- | --- | ---: | ---: | ---: |",
    ]
    for case in cases:
        case_rows = [row for row in rows if row["base"] == case.base]
        scores = " | ".join(average(case_rows, key) for key in PAIR_KEYS)
        preview = case.docx["preview"]["status"]
        if case.docx_pages == ("cv",):
            preview += " (CV only)"
        if case.base in pagination_diagnostics:
            change = pagination_diagnostics[case.base]
            preview += f" (pagination: {change['expected_pages']} → {change['actual_pages']} pages)"
        summary_lines.append(
            f"| {case.base} — {case.label} | {case.docx['regular']['status']} | "
            f"{preview} | {scores} |"
        )

    if native_overflows:
        summary_lines += ["", "## Standalone sections with additional Writer pages", "",
                          "| Section | App PDF | Writer |", "| --- | ---: | ---: |"]
        for key, result in sorted(native_overflows.items()):
            summary_lines.append(f"| {key} | 1 | {result['actual_pages']} |")
    if observations:
        summary_lines += [
            "", "## Section evidence", "",
            "Per-section measurements in `report.json` document text bounds, native glyph fonts/sizes, ",
            "portrait swatch position/crop indicators, the Web sidebar footprint, and regional raster similarity. ",
            "The sheets show actual differences in position, typography, paint and columns. ",
            "An extra native page is a layout mismatch, not a missing source; additional pages are retained. ",
            "Desktop Word was not run for this matrix. Region scores are not a semantic-equivalence claim.",
        ]
    if args.verify_diagnostic_roundtrips:
        summary_lines += [
            "", "## Diagnostic Writer save/reopen (not Word acceptance)", "",
            "| Template | Pages before / after | Body tags | Header tags | Footer tags | CV portrait | Retained |",
            "| --- | ---: | ---: | ---: | ---: | --- | --- |",
        ]
        for key, result in roundtrips.items():
            verdict = "pass" if result["pass"] else "mismatch"
            portrait = result.get("cv_portrait")
            portrait_verdict = (
                ("pass" if portrait["pass"] else "mismatch") if isinstance(portrait, dict) else "—"
            )
            summary_lines.append(
                f"| {key} | {result['pages_before']} / {result['pages_after']} | "
                f"{result['tags_before']} / {result['tags_after']} | "
                f"{result['header_tags_before']} / {result['header_tags_after']} | "
                f"{result['footer_tags_before']} / {result['footer_tags_after']} | "
                f"{portrait_verdict} | {verdict} |"
            )

    for pair in PAIR_KEYS:
        ranked = sorted((row for row in rows if pair in row), key=lambda row: float(row[pair]))
        summary_lines += [
            "", f"## Lowest similarities — {PAIR_LABELS[pair]}", "",
            "| Template | Page | DOCX evidence | RGB SSIM | Layout SSIM |",
            "| --- | --- | --- | ---: | ---: |",
        ]
        for row in ranked[:12]:
            summary_lines.append(
                f"| {row['base']} | {row['page']} | {row['docx_source']} | "
                f"{format_score(row[pair])} | {format_score(row[pair + '_layout'])} |"
            )

    (args.out_dir / "SUMMARY.md").write_text("\n".join(summary_lines) + "\n", encoding="utf-8")
    print("\n".join(summary_lines[:36]))
    print(f"\nReport written to {args.out_dir}")
    short_pagination_failed = args.require_short_pagination and any(
        row["native_pages"] != 1 for row in rows
    )
    if short_pagination_failed:
        print("Short pagination gate: at least one of the 117 references is not one Writer page.", file=sys.stderr)
    return int(short_pagination_failed or any(not result["pass"] for result in roundtrips.values()))


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
