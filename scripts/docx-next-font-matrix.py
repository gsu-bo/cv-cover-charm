"""Render and measure the 16 native font probes; no Microsoft Word claim."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory
from unicodedata import normalize
from xml.etree import ElementTree
from zipfile import ZipFile

import fitz

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def clean(text):
    return " ".join(normalize("NFC", text).split())


def pdf_metrics(path, samples):
    with fitz.open(path) as pdf:
        lines = [
            (page.number + 1, line["spans"])
            for page in pdf
            for block in page.get_text("dict", flags=fitz.TEXTFLAGS_TEXT)["blocks"]
            for line in block["lines"]
            if line["spans"]
        ]
        page_count = len(pdf)
    all_text = [clean("".join(span["text"] for span in spans)) for _, spans in lines]
    metrics = {}
    for sample in samples:
        begin = [idx for idx, line in enumerate(all_text) if line.startswith(sample["start"] + " ") or line == sample["start"]]
        end = [idx for idx, line in enumerate(all_text) if line.endswith(" " + sample["end"]) or line == sample["end"]]
        if len(begin) != 1 or len(end) != 1 or begin[0] >= end[0]:
            raise ValueError(f"{path.name}/{sample['id']}: missing, repeated or inverted sample")
        lo, hi = begin[0], end[0] + 1
        actual = " ".join(all_text[lo:hi])
        expected = " ".join((sample["start"], sample["text"], sample["end"]))
        if actual != clean(expected):
            raise ValueError(f"{path.name}/{sample['id']}: sample text changed")
        sample_lines = lines[lo:hi]
        steps = [
            b[0]["origin"][1] - a[0]["origin"][1]
            for (pa, a), (pb, b) in zip(sample_lines, sample_lines[1:])
            if pa == pb and b[0]["origin"][1] > a[0]["origin"][1]
        ]
        metrics[sample["id"]] = {
            "faces": sorted({span["font"] for _, spans in sample_lines for span in spans}),
            "bold_italic_pdf_flags": sorted({
                (bool(span["flags"] & fitz.TEXT_FONT_BOLD), bool(span["flags"] & fitz.TEXT_FONT_ITALIC))
                for _, spans in sample_lines for span in spans
            }),
            "lines": len(sample_lines),
            "pages": sorted({page for page, _ in sample_lines}),
            "baseline_step_pt": round(median(steps), 3),
            "wrap_sha256": sha256("\n".join(
                f"{p}:{txt}" for (p, _), txt in zip(sample_lines, all_text[lo:hi])
            ).encode()).hexdigest(),
        }
    return {"pages": page_count, "samples": metrics}


def verify_source(path, case, samples):
    if sha256(path.read_bytes()).hexdigest() != case["sourceSha256"]:
        raise ValueError(f"{path.name}: source does not match manifest")
    with ZipFile(path) as docx:
        main = ElementTree.fromstring(docx.read("word/document.xml"))
    for sample in samples:
        found = []
        for paragraph in main.iter(W + "p"):
            contents = "".join(node.text or "" for node in paragraph.iter(W + "t"))
            if not contents.startswith(sample["start"] + " "):
                continue
            for run in paragraph.iter(W + "r"):
                if not any((node.text or "").strip() for node in run.iter(W + "t")):
                    continue
                properties = run.find(W + "rPr")
                found.append((
                    properties.find(W + "rFonts").get(W + "ascii"),
                    properties.find(W + "b").get(W + "val"),
                    properties.find(W + "i").get(W + "val"),
                ))
        if not found or set(found) != {(case["selected"], str(int(sample["bold"])), str(int(sample["italic"])))}:
            raise ValueError(f"{path.name}/{sample['id']}: mismatched native font or style")


def run_case(source, output, engine, case, samples):
    docx = source / (case["id"] + ".docx")
    verify_source(docx, case, samples)
    folder = output / case["id"]
    folder.mkdir()
    phases = {}
    with TemporaryDirectory(prefix="cvcc-font-matrix-") as profile:
        step = 0

        def convert(inp, out, kind):
            nonlocal step
            step += 1
            subprocess.run(
                [str(engine), (Path(profile) / str(step)).as_uri(), inp.as_uri(), out.as_uri(), kind],
                timeout=120, capture_output=True, check=True,
            )

        for phase in ("source", "save-1", "save-2"):
            if phase != "source":
                saved = folder / (phase + ".docx")
                convert(docx, saved, "docx")
                docx = saved
            pdf = folder / (phase + ".pdf")
            convert(docx, pdf, "pdf")
            measured = pdf_metrics(pdf, samples)
            for sample in samples:
                flags = measured["samples"][sample["id"]]["bold_italic_pdf_flags"]
                if flags != [(sample["bold"], sample["italic"])]:
                    raise ValueError(f"{case['id']}/{phase}/{sample['id']}: PDF weight or italic flags changed")
            phases[phase] = measured
    unchanged = phases["source"] == phases["save-1"] == phases["save-2"]
    if not unchanged:
        raise ValueError(f"{case['id']}: PDF font, line geometry or page flow changed after save/reopen")
    return {**case, "save_1_and_2_match_source": unchanged, **phases["source"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--writer", required=True, type=Path)
    parser.add_argument("--case", action="append", help="Restrict to specific manifest IDs")
    args = parser.parse_args()
    source, output, engine = (x.resolve() for x in (args.source, args.output, args.writer))
    manifest = json.loads((source / "manifest.json").read_text())
    ids = [case["id"] for case in manifest["cases"]]
    if len(ids) != 16 or len(set(ids)) != 16 or set(s["id"] for s in manifest["samples"]) != {"REGULAR", "BOLD", "ITALIC", "BOLDITALIC"}:
        raise ValueError("Expected 16 unique probes covering all four style combinations")
    if args.case and (len(set(args.case)) != len(args.case) or not set(args.case) <= set(ids)):
        parser.error("--case must select distinct known probe IDs")
    selected = [case for case in manifest["cases"] if not args.case or case["id"] in args.case]
    output.mkdir()
    with TemporaryDirectory(prefix="cvcc-font-version-") as temp:
        version = json.loads(subprocess.check_output(
            [str(engine), "--version", Path(temp).as_uri()], text=True
        ).strip().splitlines()[-1])
    with ThreadPoolExecutor(max_workers=3) as pool:
        cases = list(pool.map(
            lambda case: run_case(source, output, engine, case, manifest["samples"]),
            selected,
        ))
    report = {"writer": version, "windows_word": "not-tested", "cases": cases}
    (output / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(cases)} DOCX files, {2 * len(cases)} Save/Reopen cycles and {12 * len(cases)} rendered style samples.")


if __name__ == "__main__":
    main()
