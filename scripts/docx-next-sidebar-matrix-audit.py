"""Collect every original Sidebar diagnostic case without altering the strict release gates."""
import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import fitz
from PIL import Image
from docx_next_picture_owner_qa import A, W, effective_document, picture_inventory


def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


geo = load("docx-next-sidebar-save-geometry-qa")
app = geo.app
PHASES = ("source", "saved", "saved2")


def require_matrix(source):
    names = json.loads((source / "manifest.json").read_text())
    if names != app.NAMES or len(set(names)) != 22:
        raise ValueError("Expected the unchanged 22-case application Sidebar matrix")
    return names


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def media_pixels(package):
    pixels, sizes = set(), set()
    with ZipFile(package) as zip:
        for name in zip.namelist():
            if not name.startswith("word/media/"):
                continue
            try:
                with Image.open(io.BytesIO(zip.read(name))) as image:
                    pixels.add(hashlib.sha256(image.convert("RGBA").tobytes()).hexdigest())
                    if min(image.size) > 1:
                        sizes.add(f"{image.width}x{image.height}")
            except OSError:
                continue
    return pixels, sorted(sizes)


def crop(package):
    with ZipFile(package) as archive:
        root = effective_document(archive.read("word/document.xml"))
    entries = []
    for owner in root.iter(W + "sdt"):
        tag = owner.find(W + "sdtPr/" + W + "tag")
        if tag is None or tag.get(W + "val") != "cv.person.photo":
            continue
        entries.append([
            [int(node.get(edge, "0")) for edge in ("l", "t", "r", "b")]
            for node in owner.iter(A + "srcRect")
        ])
    return entries


def collect_pdf(path, fixture):
    with fitz.open(path) as pdf:
        lanes = {}
        margins = fixture["margins"]
        for label in ("main", "side"):
            lane = fixture[label + "Lane"]
            box = fitz.Rect(
                (lane["leftMm"] - 0.5) * app.MM,
                (margins["top"] - 0.75) * app.MM,
                (lane["rightMm"] + 0.5) * app.MM,
                (297 - margins["bottom"] + 0.75) * app.MM,
            )
            lanes[label] = app.visible_story(
                fixture[label + "Text"], [page.get_text(clip=box) for page in pdf[2:]]
            )["status"]
        return {
            "pages": len(pdf),
            "both_visible_stories_match_source": all(x == "pass" for x in lanes.values()),
            "story_status": lanes,
        }


def phase_details(package, pdf, fixture, baseline_controls, owner_ids, expected_photo):
    result = {"package_sha256": sha(package), "pdf_sha256": sha(pdf), "visible": collect_pdf(pdf, fixture)}
    try:
        body, active = app.package_controls(package)
        expected_body, expected_active = baseline_controls
        result["fields"] = {
            "body": len(body),
            "active": len(active),
            "body_exact": list(body.items()) == list(expected_body.items()),
            "active_exact": active == expected_active,
            "missing_body_ids": len(set(expected_body) - set(body)),
            "missing_active_ids": len(set(expected_active) - set(active)),
        }
    except (AssertionError, KeyError, ValueError) as exc:
        result["fields"] = {"body_exact": False, "active_exact": False, "error": str(exc)}
    try:
        root = geo.history.document(package)
        table = geo.canonical_table(root, owner_ids)
        result["grids"] = {
            "root": geo.grid_record(table),
            "nested": [row["geometry"] for row in geo.nested_grids(table)],
        }
    except (AssertionError, ValueError) as exc:
        result["grids"] = {"error": str(exc)}
    if fixture["pictures"]:
        try:
            owned = picture_inventory(package, fixture["pictures"])
            embedded_pixels, embedded_sizes = media_pixels(package)
            result["photo"] = {
                "owner": owned["status"],
                "reasons": owned["pictures"][0]["reasons"],
                "owned_original_pixels": bool(
                    owned["status"] == "pass" and owned["pictures"][0]["image"]["rgbaSha256"] == expected_photo
                ),
                "original_pixels_anywhere_in_package": expected_photo in embedded_pixels,
                "embedded_nontrivial_sizes": embedded_sizes,
                "crop_attributes": crop(package),
            }
        except (AssertionError, KeyError, ValueError) as exc:
            result["photo"] = {"owner": "fail", "error": str(exc)}
    return result


def migrate(engine, paths, pdfs):
    source, saved, saved2 = paths
    steps = [(source, saved, "docx"), (saved, saved2, "docx")]
    steps.extend((docx, pdf, "pdf") for docx, pdf in zip(paths, pdfs))
    with TemporaryDirectory(prefix="cvcc-sidebar-matrix-") as folder:
        for index, (inp, out, kind) in enumerate(steps):
            if out.exists():
                out.unlink()
            process = subprocess.run(
                [str(engine), (Path(folder) / str(index)).as_uri(), inp.as_uri(), out.as_uri(), kind],
                capture_output=True, text=True, timeout=180,
            )
            if process.returncode or not out.is_file():
                raise RuntimeError(f"{inp.name}: {process.stderr}")


def audit_case(base, engine_name, engine, name, inspect_existing):
    source = base / "source"
    folder = base / engine_name
    folder.mkdir(exist_ok=True)
    fixture = json.loads((source / f"{name}.json").read_text())
    package = source / f"{name}.docx"
    if sha(package) != fixture["sourceSha256"]:
        raise ValueError(f"{name}: source hash does not match fixture")
    paths = [package, folder / f"{name}-saved.docx", folder / f"{name}-saved2.docx"]
    pdfs = [folder / f"{name}-{phase}.pdf" for phase in PHASES]
    if not inspect_existing:
        migrate(engine, paths, pdfs)
    baseline_controls = app.package_controls(package)
    root = geo.history.document(package)
    tables = [
        table for table in root.iter(W + "tbl")
        if (caption := table.find(W + "tblPr/" + W + "tblCaption")) is not None and caption.get(W + "val") == "cv.sidebar"
    ]
    if len(tables) != 1:
        raise ValueError(f"{name}: expected one declared source Sidebar owner")
    fields = geo.history.ids(tables[0])
    expected_photo = ""
    if fixture["pictures"]:
        with Image.open(source / "normalized-icc-jpeg.png") as image:
            expected_photo = hashlib.sha256(image.convert("RGBA").tobytes()).hexdigest()
    phases = {
        phase: phase_details(path, pdf, fixture, baseline_controls, fields, expected_photo)
        for phase, path, pdf in zip(PHASES, paths, pdfs)
    }
    comparison = []
    for index, (before, after) in enumerate(zip(PHASES, PHASES[1:])):
        a, b = phases[before], phases[after]
        metrics = geo.compare_pdf(pdfs[index], pdfs[index + 1])
        comparison.append({
            "from": before, "to": after,
            "exact_serialized_grids": "error" not in a["grids"] and "error" not in b["grids"] and a["grids"] == b["grids"],
            **metrics,
        })
    return {
        "engine": engine_name, "case": name, "phases": phases,
        "comparisons": comparison, "has_photo": bool(fixture["pictures"]),
    }


def compact_evidence(output, report, engines):
    output.mkdir(parents=True, exist_ok=True)
    rows = []
    for case in report["report"]:
        phases = [case["phases"][phase] for phase in PHASES]
        steps = case["comparisons"]
        photos = [phase.get("photo", {}) for phase in phases]
        first_crop = photos[0].get("crop_attributes")
        rows.append({
            "engine": case["engine"],
            "case": case["case"],
            "source_sha256": phases[0]["package_sha256"],
            "pages_source_save1_save2": "/".join(str(p["visible"]["pages"]) for p in phases),
            "body_fields_source_save1_save2": "/".join(str(p["fields"].get("body", "?")) for p in phases),
            "body_and_active_fields_exact": all(p["fields"]["body_exact"] and p["fields"]["active_exact"] for p in phases),
            "visible_stories_match_source": all(p["visible"]["both_visible_stories_match_source"] for p in phases),
            "same_page_count_and_word_sequence": all(c["pageCountsUnchanged"] and c["wordSequenceUnchanged"] for c in steps),
            "exact_visible_geometry": all(c["exactVisibleGeometry"] for c in steps),
            "exact_serialized_grids": all(c["exact_serialized_grids"] for c in steps),
            "root_grid_twips_source_save1_save2": "/".join(
                ":".join(map(str, p["grids"].get("root", {}).get("grid", []))) or "?"
                for p in phases
            ),
            "max_horizontal_word_delta_mm": round(max(c["maxAbsDxMm"] for c in steps), 6),
            "max_vertical_word_delta_mm": round(max(c["maxAbsDyMm"] for c in steps), 6),
            "photo_owner_source_save1_save2": "/".join(photo.get("owner", "n/a") for photo in photos),
            "owned_original_photo_through_two_saves": all(p.get("owned_original_pixels") for p in photos) if case["has_photo"] else "",
            "original_photo_in_package_source_save1_save2": "/".join(str(photo.get("original_pixels_anywhere_in_package", "n/a")) for photo in photos),
            "photo_media_sizes_source_save1_save2": "/".join("+".join(p.get("embedded_nontrivial_sizes", [])) or "n/a" for p in photos),
            "crop_attributes_exact": all(p.get("crop_attributes") == first_crop for p in photos) if case["has_photo"] else "",
        })
    with (output / "sidebar-matrix.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    summary = {key: value for key, value in report.items() if key != "report"}
    summary["engines"] = {}
    for engine, program in engines.items():
        with TemporaryDirectory(prefix="cvcc-sidebar-engine-") as temp:
            raw = subprocess.check_output([str(Path(program).resolve()), "--version", Path(temp).as_uri()], text=True)
        version = json.loads(raw.strip().splitlines()[-1])
        selected = [row for row in rows if row["engine"] == engine]
        summary["engines"][engine] = {
            "version": version["ProductVersion"] + version["ProductExtension"],
            "build": version["BuildId"],
            "cases": len(selected),
            **{key: sum(row[key] is True for row in selected) for key in (
                "body_and_active_fields_exact", "visible_stories_match_source", "same_page_count_and_word_sequence",
                "exact_visible_geometry", "exact_serialized_grids", "owned_original_photo_through_two_saves",
            )},
            "photo_cases": sum(row["photo_owner_source_save1_save2"] != "n/a/n/a/n/a" for row in selected),
        }
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Contains source/manifest.json and fresh diagnostic packages")
    parser.add_argument("--writer", action="append", required=True, metavar="LABEL=/path/to/lo-kit")
    parser.add_argument("--inspect-existing", action="store_true", help="Audit DOCX/PDF artifacts already rendered in this folder")
    parser.add_argument("--compact-output", type=Path, help="Write compact per-case CSV and renderer summary")
    args = parser.parse_args()
    folder = args.folder.resolve()
    writers = dict(row.split("=", 1) for row in args.writer)
    names = require_matrix(folder / "source")
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [
            pool.submit(audit_case, folder, label, Path(path).resolve(), name, args.inspect_existing)
            for name in names for label, path in writers.items()
        ]
        cases = [job.result() for job in jobs]
    report = {
        "audited_checkout": subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
        "scope": "exact OOXML and visible Writer results; not desktop Word or live UNO object lifetime",
        "existing_release_gates_changed": False,
        "desktop_word": "not-tested",
        "report": cases,
    }
    (folder / "matrix-audit.json").write_text(json.dumps(report, indent=2) + "\n")
    if args.compact_output:
        compact_evidence(args.compact_output, report, writers)
    print(f"Collected {len(cases)} engine/case rows.")


if __name__ == "__main__":
    main()
