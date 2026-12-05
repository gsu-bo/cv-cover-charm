"""Measured layout evidence; these observations are not an acceptance test."""
from __future__ import annotations

import json
from pathlib import Path

import fitz
import numpy as np
from PIL import Image
from skimage.metrics import structural_similarity

A4 = (210, 297)
# The fixture's three deliberately distinct, saturated portrait patches.
PORTRAIT_SWATCHES = ((201, 72, 56), (36, 107, 175), (229, 197, 81))
REGIONS = {
    "upper_40mm": (0, 0, 210, 40),
    "lower_27mm": (0, 270, 210, 297),
    "body": (0, 40, 210, 270),
    "left_60mm": (0, 40, 60, 270),
    "right_60mm": (150, 40, 210, 270),
}


def pixels(path: Path) -> np.ndarray:
    with Image.open(path) as image:
        return np.asarray(image.convert("RGB"), dtype=np.int16)


def portrait_swatch_evidence(rgb: np.ndarray) -> dict:
    height, width = rgb.shape[:2]
    masks = [np.max(np.abs(rgb - color), axis=2) <= 8 for color in PORTRAIT_SWATCHES]
    counts = [int(mask.sum()) for mask in masks]
    # A single shade can also occur in template chrome. Do not invent a photo
    # bbox without evidence of all three marks from the drawn fixture.
    if min(counts) < 25:
        return {"detected": False, "swatch_pixels": counts}
    ys, xs = np.nonzero(np.logical_or.reduce(masks))
    return {
        "detected": True,
        "bbox_mm": [round(value, 2) for value in (
            xs.min() * A4[0] / width, ys.min() * A4[1] / height,
            (xs.max() + 1) * A4[0] / width, (ys.max() + 1) * A4[1] / height,
        )],
        "swatch_share": [round(count / sum(counts), 4) for count in counts],
    }


def glyph_evidence(path: Path, index: int) -> dict:
    with fitz.open(path) as document:
        page = document[index]
        spans = [
            span
            for block in page.get_text("dict", flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)["blocks"]
            for line in block.get("lines", [])
            for span in line["spans"] if span["text"].strip()
        ]
        if not spans:
            return {"fonts": [], "text_bbox_mm": None, "text_span_count": 0}
        boxes = [span["bbox"] for span in spans]
        rect = page.rect
        box = (min(b[0] for b in boxes), min(b[1] for b in boxes),
               max(b[2] for b in boxes), max(b[3] for b in boxes))
        return {
            "fonts": sorted({(span["font"], round(span["size"], 2)) for span in spans}),
            "text_bbox_mm": [round(value, 2) for value in (
                box[0] * A4[0] / rect.width, box[1] * A4[1] / rect.height,
                box[2] * A4[0] / rect.width, box[3] * A4[1] / rect.height,
            )],
            "text_span_count": len(spans),
        }


def section_observations(
    gallery_json: Path, section: str, page_index: int,
    files: dict[str, Path], app_pdf: Path, writer_pdf: Path, writer_index: int,
    aligned: bool,
) -> dict:
    web = json.loads(gallery_json.read_text())["web"][page_index]
    source = {key: pixels(value) for key, value in files.items()}
    d = {
        "web_font_samples": sorted({node["font"] for node in web["nodes"] if node["text"]}),
        "web_sidebar_mm": web.get("sidebar"),
        "web_photo_box_mm": web["photo"],
        "pdf_glyphs": glyph_evidence(app_pdf, page_index),
        "writer_glyphs": glyph_evidence(writer_pdf, writer_index),
        "photo_marks": {key: portrait_swatch_evidence(image) for key, image in source.items()} if section != "letter" else {},
    }
    # Scores are reported only for one-to-one pages. For overflow cases retain
    # every native page and show the independent first view without a score.
    if aligned:
        height, width = source["pdf"].shape[:2]
        regions = {}
        for key, (x0, y0, x1, y1) in REGIONS.items():
            region = np.s_[round(y0 * height / A4[1]):round(y1 * height / A4[1]),
                           round(x0 * width / A4[0]):round(x1 * width / A4[0])]
            regions[key] = round(float(structural_similarity(
                source["pdf"][region], source["docx"][region], channel_axis=2, data_range=255,
            )), 5)
        d["pdf_writer_regions"] = regions
    return d
