#!/usr/bin/env python3
"""Save/reopen the downloaded Modern photo reference in stable Writer builds."""
import argparse
import hashlib
import json
from collections import Counter
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import fitz
import numpy as np
from PIL import Image

from dossier_matrix_observations import portrait_swatch_evidence
from dossier_visual_parity import preview_roundtrip_result, renderer_versions, run


def photo_assets(path):
    matches = set()
    with ZipFile(path) as z:
        for name in z.namelist():
            if name.startswith("word/media/"):
                try:
                    with Image.open(BytesIO(z.read(name))) as img:
                        if img.size == (160, 200):
                            matches.add(hashlib.sha256(img.convert("RGBA").tobytes()).hexdigest())
                except OSError:
                    continue
    return matches


def painted_photo(pdf, page_index):
    with fitz.open(pdf) as document:
        pixmap = document[page_index].get_pixmap(dpi=144, alpha=False)
        rgb = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(pixmap.height, pixmap.width, 3)
        return portrait_swatch_evidence(rgb.astype(np.int16))


def main(source, engines):
    output = {"source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "writers": []}
    for engine in engines:
        with TemporaryDirectory(prefix="cvcc-189-writer-") as tmp:
            directory = Path(tmp)
            initial = directory / "initial.pdf"
            saved = directory / "saved.docx"
            reopened = directory / "reopened.pdf"
            steps = [(source, initial, "pdf"), (source, saved, "docx"), (saved, reopened, "pdf")]
            for index, (inp, out, fmt) in enumerate(steps):
                run([str(engine), (directory / f"profile-{index}").as_uri(), inp.as_uri(), out.as_uri(), fmt])
            result = preview_roundtrip_result(source, saved, initial, reopened)
            result["visual_photo_swatches"] = {
                part: {"before": painted_photo(initial, index), "after": painted_photo(reopened, index)}
                for part, index in (("cover", 0), ("cv", 2))
            }
            for record in result["visual_photo_swatches"].values():
                before, after = record["before"], record["after"]
                record["same_visible_crop_marks"] = bool(
                    before["detected"] and after["detected"]
                    and max(abs(a - b) for a,b in zip(before["bbox_mm"], after["bbox_mm"])) <= 0.3
                    and max(abs(a - b) for a,b in zip(before["swatch_share"], after["swatch_share"])) <= 0.02
                )
            original = photo_assets(source)
            result["same_original_photo_pixels"] = bool(original) and original <= photo_assets(saved)
            result["original_photo_assets"] = len(original)
            result["writer"] = renderer_versions(engine)
            output["writers"].append(result)
    print(json.dumps(output, indent=2))
    return int(not all(
        result["pass"] and result["same_original_photo_pixels"]
        and all(photo["same_visible_crop_marks"] for photo in result["visual_photo_swatches"].values())
        for result in output["writers"]
    ))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("docx", type=Path)
    parser.add_argument("writer", type=Path, nargs="+")
    options = parser.parse_args()
    raise SystemExit(main(options.docx.resolve(), [writer.resolve() for writer in options.writer]))
