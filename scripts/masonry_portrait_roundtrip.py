"""Check real Modern/Masonry app downloads through two Writer save/reopen cycles."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import io
import json
from pathlib import Path
import runpy
import subprocess
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import fitz
import numpy as np
from PIL import Image


photo_inventory = runpy.run_path(
    str(Path(__file__).with_name("docx-next-native-photo-qa.py"))
)["compare"]
POINTS_PER_MM = 72 / 25.4
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
WP = "{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}"
CASES = [
    ("word-masonry-page-1", 1, None),
    ("word-masonry-page-2", 2, 0),
    ("dossier-masonry-page-2", 4, 2),
    ("masonry-portrait-edge-square", 1, 0),
    ("masonry-portrait-circle", 1, 0),
    ("masonry-portrait-uncropped-portrait", 1, 0),
    ("masonry-portrait-edge-rect", 1, 0),
]


def photo_samples(page, frame):
    """Sample the interior of the authored frame, never the unclipped PDF image bbox."""
    x, y, w, h = frame
    pix = page.get_pixmap(matrix=fitz.Matrix(3, 3), alpha=False)
    array = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    return np.array([
        array[
            round((y + v * h) * POINTS_PER_MM * 3),
            round((x + u * w) * POINTS_PER_MM * 3),
        ]
        for u in (0.28, 0.4, 0.52, 0.64, 0.72)
        for v in (0.28, 0.4, 0.52, 0.64, 0.72)
    ], dtype=float)


def expected_samples(source, portrait):
    with ZipFile(source) as archive:
        with Image.open(io.BytesIO(archive.read(portrait["media"]))) as image:
            rgb = image.convert("RGB")
    crop = {key: value / 100000 for key, value in portrait["crop"].items()}
    width = 1 - crop["l"] - crop["r"]
    height = 1 - crop["t"] - crop["b"]
    return np.array([
        rgb.getpixel((
            int((crop["l"] + u * width) * rgb.width),
            int((crop["t"] + v * height) * rgb.height),
        ))
        for u in (0.28, 0.4, 0.52, 0.64, 0.72)
        for v in (0.28, 0.4, 0.52, 0.64, 0.72)
    ], dtype=float)


def native_cv_evidence(path):
    with ZipFile(path) as archive:
        doc = ET.fromstring(archive.read("word/document.xml"))
    tags = Counter(
        node.attrib[W + "val"] for node in doc.iter(W + "tag")
        if node.attrib.get(W + "val", "").startswith("cv.")
    )
    portrait_tiles = [
        tile.attrib for draw in doc.iter(W + "drawing")
        if any(node.get("name") == "cv.person.photo" for node in draw.iter(WP + "docPr"))
        for tile in draw.iter(A + "tile")
    ]
    return tags, portrait_tiles


def convert(engine, source, target, kind):
    with TemporaryDirectory() as profile:
        subprocess.run(
            [str(engine), Path(profile).as_uri(), source.as_uri(), target.as_uri(), kind],
            timeout=120, check=True, capture_output=True,
        )


def run_case(engine, directory, out_dir, case):
    name, pages, photo_page = case
    source = directory / (name + ".docx")
    first_pdf = out_dir / (name + ".pdf")
    convert(engine, source, first_pdf, "pdf")
    evidence = {"case": name, "pages": pages, "cycles": []}
    previous = source
    cv_tags, original_tiles = native_cv_evidence(source)
    assert cv_tags, (name, "no authored CV field IDs")
    with fitz.open(first_pdf) as initial:
        assert len(initial) == pages, (name, len(initial), pages)
        words = lambda page: Counter(word[4].replace("\uf0b7", "•") for word in page.get_text("words"))
        assert all(marker in initial[-1].get_text() for marker in
                   ("Kurzes Projekt", "Weiteres Projekt", "Ausführliches Projekt")), name
        for cycle in (1, 2):
            saved = out_dir / f"{name}-saved-{cycle}.docx"
            reopened_pdf = out_dir / f"{name}-reopened-{cycle}.pdf"
            convert(engine, previous, saved, "docx")
            convert(engine, saved, reopened_pdf, "pdf")
            saved_tags, saved_tiles = native_cv_evidence(saved)
            assert saved_tags == cv_tags, (name, cycle, "CV body field IDs",
                                           cv_tags - saved_tags, saved_tags - cv_tags)
            assert len(saved_tiles) == len(original_tiles), (name, cycle, "portrait crop representation")
            with fitz.open(reopened_pdf) as reopened:
                assert len(reopened) == pages, (name, cycle, len(reopened), pages)
                assert all(words(before) == words(after) for before, after in zip(initial, reopened)), (name, cycle, "page text")
                photos = [row for row in photo_inventory(source, saved)
                          if row["pictureId"] == "cv.person.photo"]
                if photo_page is None:
                    assert not photos, (name, cycle, "unexpected CV portrait")
                    evidence["cycles"].append({"cycle": cycle, "cvBodyFieldIds": sum(cv_tags.values())})
                else:
                    assert len(photos) == 1, (name, cycle, "missing CV portrait")
                    row = photos[0]
                    assert row["originalPhotoPixels"] == "pass", (name, cycle, "original pixels", row)
                    assert row["nativeFrameGeometry"] == "pass", (name, cycle, "frame or border", row)
                    # These fixtures use the same left-aligned Modern CV title and
                    # measured margins. This origin is independent of crop changes.
                    frame = (24.0, 52.0, *row["source"]["extentMm"])
                    before = photo_samples(initial[photo_page], frame)
                    after = photo_samples(reopened[photo_page], frame)
                    expect = expected_samples(source, row["source"])
                    drift = round(float(np.mean(abs(after - before))), 3)
                    crop_error = round(float(np.median(abs(after - expect))), 3)
                    assert drift <= 12, (name, cycle, drift, "visible drift")
                    assert crop_error <= 22, (name, cycle, crop_error, "authored crop")
                    evidence["cycles"].append({
                        "cycle": cycle, "sampleMeanDrift": drift, "sampleMedianCropError": crop_error,
                        "cvBodyFieldIds": sum(cv_tags.values()), "savedTiles": saved_tiles,
                        **row,
                    })
            previous = saved
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    directory, engine, out_dir = args.directory.resolve(), args.engine.resolve(), args.output.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda case: run_case(engine, directory, out_dir, case), CASES))
    (out_dir / "masonry-portrait-report.json").write_text(json.dumps(results, indent=2) + "\n")
    print(f"{len(results)} actual app downloads, 2 save/reopen cycles each")


if __name__ == "__main__":
    main()
