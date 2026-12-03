"""Verify visible and native photo preservation in real Modern Sidebar DOCX downloads."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

import fitz
import numpy as np

from masonry_portrait_roundtrip import (
    convert, expected_samples, native_cv_evidence, photo_inventory, photo_samples,
)

CV = "cv.person.photo"
COVER = "cover.photo"
# Fixture origins measured independently on the pre-change source renders.
# A raw, unclipped image rectangle cannot serve as its own position oracle.
CASES = {
    "single": [
        ("cv-left", 1, [(CV, 0, 8, 52)]),
        ("cv-right", 1, [(CV, 0, 155, 52)]),
        ("dossier", 3, [(COVER, 0, 129, 47), (CV, 2, 8, 52)]),
    ],
    "two": [
        ("word-download-left", 2, [(CV, 0, 8, 52)]),
        ("word-download-right", 2, [(CV, 0, 155, 52)]),
        ("dossier-paired-main", 4, [(CV, 2, 8, 52)]),
        ("dossier-paired-sidebar", 4, [(CV, 2, 8, 52)]),
    ],
}


def words(page):
    # Writer changes the glyph/spacing used for a bullet, not its following word.
    return Counter(page.get_text().replace("\uf0b7", " • ").replace("•", " • ").split())


def run_case(engine, source_dir, output_dir, case):
    name, pages, photo_frames = case
    source = source_dir / (name + ".docx")
    first_pdf = output_dir / (name + ".pdf")
    convert(engine, source, first_pdf, "pdf")
    field_ids, orig_tiles = native_cv_evidence(source)
    assert field_ids and len(orig_tiles) == 1, (name, "unverified source CV crop/fields")
    current = source
    evidence = {"file": name, "pages": pages, "cycles": []}
    with fitz.open(first_pdf) as first:
        assert len(first) == pages, (name, len(first), pages)
        for cycle in (1, 2):
            saved = output_dir / f"{name}-saved-{cycle}.docx"
            pdf = output_dir / f"{name}-reopened-{cycle}.pdf"
            convert(engine, current, saved, "docx")
            convert(engine, saved, pdf, "pdf")
            tags, tiles = native_cv_evidence(saved)
            assert tags == field_ids and len(tiles) == 1, (name, cycle, "CV tags/encoding")
            photos = {row["pictureId"]: row for row in photo_inventory(source, saved)
                      if row["pictureId"] in (CV, COVER)}
            assert set(photos) == {id for id, _, _, _ in photo_frames}, (name, "portrait IDs")
            with fitz.open(pdf) as reopened:
                assert len(reopened) == pages, (name, cycle, len(reopened), pages)
                assert all(words(a) == words(b) for a, b in zip(first, reopened)), (name, cycle, "page words")
                for photo_id, page_index, x_mm, y_mm in photo_frames:
                    picture = photos[photo_id]
                    assert picture["originalPhotoPixels"] == "pass", (name, cycle, "original pixels", picture)
                    assert picture["nativeFrameGeometry"] == "pass", (name, cycle, "frame", picture)
                    authored = picture["source"]
                    frame = (x_mm, y_mm, *authored["extentMm"])
                    before = photo_samples(first[page_index], frame)
                    after = photo_samples(reopened[page_index], frame)
                    expected = expected_samples(source, authored)
                    drift = float(np.mean(abs(before - after)))
                    mismatch = float(np.median(abs(after - expected)))
                    assert drift <= 12, (name, cycle, photo_id, drift, "visible drift")
                    assert mismatch <= 22, (name, cycle, photo_id, mismatch, "authored crop")
                    evidence["cycles"].append({
                        "cycle": cycle, "page": page_index + 1, "frameMm": frame,
                        "meanColorDrift": round(drift, 3), "medianAuthoredColorError": round(mismatch, 3),
                        "cvBodyFieldIds": sum(tags.values()), **picture,
                    })
            current = saved
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("single_page_dir", type=Path)
    parser.add_argument("two_page_dir", type=Path)
    parser.add_argument("--engine", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    dirs = {"single": args.single_page_dir.resolve(), "two": args.two_page_dir.resolve()}
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(run_case, args.engine.resolve(), dirs[group], output, case)
                for group, cases in CASES.items() for case in cases]
        evidence = [job.result() for job in jobs]
    (output / "sidebar-portrait-report.json").write_text(json.dumps(evidence, indent=2) + "\n")
    print(f"{len(evidence)} real app downloads, two save/reopen cycles per file")


if __name__ == "__main__":
    main()
