"""Compare the real Modern Sidebar free-photo downloads to their saved Web coordinates."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

import fitz
import numpy as np

from modern_sidebar_portrait_roundtrip import (
    CV, convert, expected_samples, native_cv_evidence, photo_inventory, photo_samples, words,
)


def visible_frame_error(page, photo, frame):
    # A Writer tile can extend well beyond the clip. Transform the independent
    # authored source-window fractions onto each painted original image tile.
    left, top, right, bottom = (photo["crop"][key] / 100000 for key in "ltrb")
    x, y, w, h = frame
    expected = (x, y, x + w, y + h)
    errors = []
    for image in page.get_image_info():
        if (image["width"], image["height"]) != (photo["widthPx"], photo["heightPx"]):
            continue
        x0, y0, x1, y1 = (value * 25.4 / 72 for value in image["bbox"])
        width, height = x1 - x0, y1 - y0
        actual = (
            x0 + width * left, y0 + height * top,
            x1 - width * right, y1 - height * bottom,
        )
        errors.append(max(abs(a - b) for a, b in zip(actual, expected)))
    assert errors, "Original photo not painted on the expected page"
    return min(errors)


def run_case(engine, directory, output, case):
    side, kind = case
    name = f"{side}-{kind}"
    meta = json.loads((directory / f"{side}.json").read_text())
    frame = meta["frame"]
    page_index = 0 if kind == "cv" else 2
    pages = page_index + meta["cvPages"]
    source = directory / f"{name}.docx"
    result = {"file": name, "page": page_index + 1, "pages": pages, "frameMm": frame, "cycles": []}
    rendered = output / f"{name}.pdf"
    convert(engine, source, rendered, "pdf")
    current = source
    original_tags, source_tiles = native_cv_evidence(source)
    assert original_tags and len(source_tiles) == 1
    with fitz.open(rendered) as initial, fitz.open(directory / f"{side}-cv.pdf") as app:
        assert len(initial) == pages and len(app) == meta["cvPages"], name
        reference = photo_samples(app[0], frame)
        for cycle in (1, 2):
            saved = output / f"{name}-saved-{cycle}.docx"
            pdf = output / f"{name}-reopened-{cycle}.pdf"
            convert(engine, current, saved, "docx")
            convert(engine, saved, pdf, "pdf")
            tags, tiles = native_cv_evidence(saved)
            assert tags == original_tags and len(tiles) == 1, (name, cycle, "CV tags or crop encoding")
            row = next(item for item in photo_inventory(source, saved) if item["pictureId"] == CV)
            assert row["originalPhotoPixels"] == row["nativeFrameGeometry"] == "pass", (name, cycle, row)
            with fitz.open(pdf) as reopened:
                assert len(reopened) == pages, (name, cycle, len(reopened))
                assert all(words(a) == words(b) for a, b in zip(initial, reopened)), (name, cycle, "page words")
                source_error = visible_frame_error(initial[page_index], row["source"], frame)
                saved_error = visible_frame_error(reopened[page_index], row["source"], frame)
                assert max(source_error, saved_error) <= 0.6, (name, cycle, source_error, saved_error)
                before = photo_samples(initial[page_index], frame)
                after = photo_samples(reopened[page_index], frame)
                crop = float(np.median(abs(after - expected_samples(source, row["source"]))))
                web = float(np.median(abs(reference - after)))
                drift = float(np.mean(abs(before - after)))
                assert crop <= 12 and web <= 12 and drift <= 12, (name, cycle, crop, web, drift)
                result["cycles"].append({
                    "cycle": cycle, "sourcePositionErrorMm": round(source_error, 3),
                    "savedPositionErrorMm": round(saved_error, 3), "meanColorDrift": round(drift, 3),
                    "medianWebColorError": round(web, 3), "medianAuthoredColorError": round(crop, 3),
                    "cvBodyFieldIds": sum(tags.values()), **row,
                })
            current = saved
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    directory, engine, output = args.directory.resolve(), args.engine.resolve(), args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    cases = [(side, kind) for side in ("left", "right") for kind in ("cv", "dossier")]
    with ThreadPoolExecutor(max_workers=2) as pool:
        evidence = list(pool.map(lambda case: run_case(engine, directory, output, case), cases))
    (output / "free-portrait-report.json").write_text(json.dumps(evidence, indent=2) + "\n")
    print(f"{len(evidence)} real app downloads, two save/reopen cycles per file")


if __name__ == "__main__":
    main()
