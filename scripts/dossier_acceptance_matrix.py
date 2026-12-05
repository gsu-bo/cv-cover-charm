#!/usr/bin/env python3
"""Join the current browser/raster audit and the pinned Writer short-case evidence.

Does not grant product eligibility. Missing or duplicate evidence fails instead
of allowing a family to disappear from the recorded release boundary.
"""
import argparse
import csv
import json
from pathlib import Path
from statistics import mean

PARTS = ("cover", "letter", "cv")
ROOT = Path(__file__).resolve().parents[1]
QA = ROOT / "docs/qa"
BASELINE = "cb59d881ed40c5d7758261ea6a5ee3cbed627669"
OLDER_VISUAL = "16a97a453f908117adf1b93d4805a1e6ebbae622"


def unique_by(records, key, name):
    result = {}
    for record in records:
        identity = key(record)
        if identity in result:
            raise ValueError(f"{name}: duplicate {identity}")
        result[identity] = record
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("visual_report", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    latest = json.loads(args.visual_report.read_text())
    templates = unique_by(latest["templates"], lambda x: x["base"], "templates")
    current = unique_by(latest["pages"], lambda x: (x["base"], x["page"]), "current visual")
    with (QA / "native-pagination-2026-12-03/short-reference-pagination.csv").open() as f:
        baseline = unique_by(csv.DictReader(f), lambda x: (x["template"], x["section"]), "Writer")
    with (QA / "visual-parity-2026-12-03/section-matrix.csv").open() as f:
        legacy = unique_by(csv.DictReader(f), lambda x: (x["template"], x["section"]), "older visual")
    expected = {(label, part) for label in templates for part in PARTS}
    if len(templates) != 39 or current.keys() != expected or baseline.keys() != expected or legacy.keys() != expected:
        raise ValueError("The matrix must contain the same 39 templates and 117 sections in every input")
    if len({t["template"] for t in templates.values()}) != 39:
        raise ValueError("The matrix contains duplicate template IDs")

    rows = []
    for key in sorted(expected, key=lambda k: (k[0], PARTS.index(k[1]))):
        label, part = key
        template = templates[label]
        recorded = template["docx"]["regular"]["status"]
        if recorded != ("exported" if template["template"] == "modern" else "blocked"):
            raise ValueError(f"Unexpected normal export status for {label}: {recorded}")
        pdf_score = float(current[key]["web_pdf"])
        if not 0 <= pdf_score <= 1:
            raise ValueError(f"Invalid raster score for {key}")
        b, old = baseline[key], legacy[key]
        rows.append({
            "reference": label,
            "template": template["template"],
            "document": part,
            "web_pdf_rgb_ssim": f"{pdf_score:.6f}",
            "regular_docx_dossier": "GO_REVIEWED_PROFILE" if recorded == "exported" else "NO_GO",
            "current_docx_comparison_source": current[key]["docx_source"],
            "current_tdf_pages_if_rendered": current[key]["native_pages"] or "",
            "prior_writer_section_source": b["docx_path"],
            "prior_tdf_pages": b["writer_tdf_pages"],
            "prior_ubuntu_pages": b["writer_ubuntu_pages"],
            "older_tdf_roundtrip": old["writer_tdf_roundtrip"],
            "older_ubuntu_roundtrip": old["writer_ubuntu_roundtrip"],
            "desktop_word_in_this_matrix": "NOT_RUN",
        })
    args.output.mkdir(parents=True, exist_ok=True)
    with (args.output / "sections.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)

    scores = [float(row["web_pdf_rgb_ssim"]) for row in rows]
    stats = {
        "current_source_sha": latest["source_sha"],
        "prior_writer_pagination_sha": BASELINE,
        "older_roundtrip_columns_sha": OLDER_VISUAL,
        "templates": len(templates),
        "sections": len(rows),
        "actual_dossier_pdf_downloads": len(templates),
        "regular_docx_downloads": sum(t["docx"]["regular"]["status"] == "exported" for t in templates.values()),
        "blocked_regular_docx_templates": sum(t["docx"]["regular"]["status"] == "blocked" for t in templates.values()),
        "current_writer_rendered_sections": latest["counts"]["pages_with_docx"],
        "current_renderer_versions": latest["renderer_versions"],
        "web_pdf_ssim_min": round(min(scores), 6),
        "web_pdf_ssim_mean": round(mean(scores), 6),
        "desktop_word_in_this_matrix": "NOT_RUN",
    }
    (args.output / "summary.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
