"""Regression checks for explicit Writer runtime selection."""
import fitz
import hashlib
import numpy as np
from io import BytesIO
import json
from pathlib import Path
from PIL import Image
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.parse import unquote, urlparse
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import dossier_visual_parity as parity


class WriterRuntimeTests(unittest.TestCase):
    @staticmethod
    def sample(directory, base):
        source = directory / f"{base}.docx"
        source.touch()
        return parity.TemplateCase(
            base, base, base, directory, "", {"preview": {"status": "exported", "file": source.name}},
        )

    def test_kit_uses_fresh_profiles_and_file_uris_for_each_document(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            out = root / "output directory"
            samples = [self.sample(root, base) for base in ("first", "second")]
            calls = []

            def convert(argv, *, timeout):
                calls.append(argv)
                self.assertEqual(argv[0], "/fixture/lo-kit")
                self.assertEqual(argv[-1], "pdf")
                self.assertEqual(timeout, 180)
                self.assertTrue(Path(unquote(urlparse(argv[2]).path)).is_file())
                Path(unquote(urlparse(argv[3]).path)).write_bytes(b"%PDF" + bytes(1000))

            with patch.object(parity, "run", side_effect=convert), patch.object(
                parity, "require_command", side_effect=AssertionError("Unexpected CLI lookup"),
            ):
                outputs = parity.convert_all_docx_to_pdf(samples, out, Path("/fixture/lo-kit"))
            self.assertEqual(list(outputs), ["first", "second"])
            self.assertNotEqual(calls[0][1], calls[1][1])
            self.assertTrue(all("%20" in command[3] for command in calls))

    def test_cli_remains_default_and_old_pdf_cannot_hide_a_failed_conversion(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            out = root / "out"
            out.mkdir()
            (out / "first.pdf").write_bytes(b"%PDF" + bytes(1000))
            with patch.object(parity, "run") as run, patch.object(parity, "require_command") as lookup:
                with self.assertRaisesRegex(RuntimeError, "did not create a usable PDF"):
                    parity.convert_all_docx_to_pdf([self.sample(root, "first")], out)
            lookup.assert_called_once_with("libreoffice")
            self.assertEqual(run.call_args.args[0][0], "libreoffice")
            self.assertFalse((out / "first.pdf").exists())

    def test_kit_version_reports_build_and_rejects_unidentified_output(self):
        valid = {"ProductName": "LibreOffice", "ProductVersion": "25.8",
                 "ProductExtension": ".7.3", "BuildId": "stable-build"}
        with patch.object(parity, "run", return_value=subprocess.CompletedProcess(
            [], 0, "runtime notice\n" + json.dumps(valid), "",
        )) as run:
            versions = parity.renderer_versions(Path("/fixture/lo-kit"))
        self.assertIn("LibreOfficeKit 25.8.7.3 (stable-build)", versions)
        self.assertEqual(run.call_args.args[0][:2], ["/fixture/lo-kit", "--version"])
        with patch.object(parity, "run", return_value=subprocess.CompletedProcess([], 0, "version", "")):
            with self.assertRaisesRegex(RuntimeError, "Unrecognised LibreOfficeKit"):
                parity.renderer_versions(Path("/fixture/lo-kit"))


class PaginationDiagnosticTests(unittest.TestCase):
    def make_pdf(self, root, num_pages):
        path = root / "input.pdf"
        with fitz.open() as document:
            for index in range(num_pages):
                page = document.new_page()
                page.insert_text((30, 50), f"Page {index + 1}")
            document.save(path)
        return path

    def case(self, root, kind="preview", opt_in=False, cv_only=False, roundtrip=False):
        return parity.TemplateCase(
            "15-Neon", "neon", "Neon", root, "",
            {kind: {"status": "exported", "file": "output.docx",
                    **({"pageCountDiagnostic": True} if opt_in else {}),
                    **({"roundtripDiagnostic": True} if roundtrip else {}),
                    **({"part": "cv"} if cv_only else {})}},
        )

    def test_additional_preview_page_retains_all_rasters_without_scoring(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            pdf = self.make_pdf(root, 4)
            aligned, observation = parity.rasterize_case_docx(
                self.case(root, opt_in=True), pdf, root / "out", root / "pagination-diagnostics",
            )
            self.assertEqual(aligned, {})
            self.assertEqual(observation["expected_pages"], 3)
            self.assertEqual(observation["actual_pages"], 4)
            self.assertEqual(len(observation["raster_names"]), 4)
            self.assertTrue(all(
                (root / "pagination-diagnostics" / name).is_file()
                for name in observation["raster_names"]
            ))
            self.assertFalse((root / "out").exists())

    def test_matching_preview_is_scored_and_no_observation_is_added(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            aligned, observation = parity.rasterize_case_docx(
                self.case(root, opt_in=True), self.make_pdf(root, 3), root / "out", root / "pagination-diagnostics",
            )
            self.assertEqual(tuple(aligned), parity.PAGE_KINDS)
            self.assertIsNone(observation)

    def test_save_reopen_only_preview_still_rejects_extra_pages(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            extra = self.make_pdf(root, 4)
            with self.assertRaisesRegex(RuntimeError, "expected 3 PDF pages, found 4"):
                parity.rasterize_case_docx(
                    self.case(root, roundtrip=True), extra, root / "out", root / "pagination-diagnostics",
                )

    def test_missing_pages_and_normal_exports_keep_the_strict_gate(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            incomplete = self.make_pdf(root, 2)
            for kind, opt_in in (("preview", False), ("preview", True), ("regular", True)):
                with self.subTest(kind=kind, opt_in=opt_in), self.assertRaisesRegex(
                    RuntimeError, "expected 3 PDF pages, found 2",
                ):
                    parity.rasterize_case_docx(
                        self.case(root, kind=kind, opt_in=opt_in), incomplete, root / "out", root / "pagination-diagnostics",
                    )
            extra = self.make_pdf(root, 4)
            for kind, opt_in in (("preview", False), ("regular", True)):
                with self.subTest(kind=kind, opt_in=opt_in), self.assertRaisesRegex(
                    RuntimeError, "expected 3 PDF pages, found 4",
                ):
                    parity.rasterize_case_docx(
                        self.case(root, kind=kind, opt_in=opt_in), extra, root / "out", root / "pagination-diagnostics",
                    )
            with self.assertRaisesRegex(RuntimeError, "expected 1 PDF pages, found 4"):
                parity.rasterize_case_docx(
                    self.case(root, opt_in=True, cv_only=True), extra, root / "out", root / "pagination-diagnostics",
                )


class NativeMatrixTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        name = "01-Native--native-cover.docx"
        with ZipFile(self.root / name, "w") as doc:
            for entry in ("[Content_Types].xml", "word/document.xml", "word/styles.xml",
                          "word/_rels/document.xml.rels"):
                doc.writestr(entry, "<test/>")
        self.source = {"part": "cover", "status": "exported", "file": name,
                       "sha256": hashlib.sha256((self.root / name).read_bytes()).hexdigest(),
                       "modelIssues": []}

    def test_matrix_is_optional_for_old_batches_but_exact_if_present(self):
        item = {"base": "01-Native"}
        self.assertIsNone(parity.read_native_matrix(item, {"cover"}, self.root))
        item["nativeMatrix"] = [self.source]
        self.assertEqual(parity.read_native_matrix(item, {"cover"}, self.root), {"cover": self.source})
        with self.assertRaisesRegex(RuntimeError, "Missing native matrix parts"):
            parity.read_native_matrix(item, {"cover", "cv"}, self.root)
        with self.assertRaisesRegex(RuntimeError, "Invalid native matrix part"):
            parity.read_native_matrix(item, {"cv"}, self.root)
        with self.assertRaisesRegex(RuntimeError, "Invalid native matrix part"):
            parity.read_native_matrix({**item, "nativeMatrix": [self.source, self.source]}, {"cover"}, self.root)
        with self.assertRaisesRegex(RuntimeError, "DOCX digest mismatch"):
            bad = {**self.source, "sha256": "a" * 64}
            parity.read_native_matrix({**item, "nativeMatrix": [bad]}, {"cover"}, self.root)

    def test_overflow_retains_each_page_under_the_correct_part(self):
        path = self.root / "writer.pdf"
        with fitz.open() as pdf:
            for value in ("CV first page", "CV extra page"):
                pdf.new_page().insert_text((30, 50), value)
            pdf.save(path)
        first, diagnostic = parity.native_part_view(
            path, self.root / "aligned", self.root / "overflow", "01-Native", "cv",
        )
        self.assertEqual(first.name, "01-Native--cv-page-01.png")
        self.assertEqual(diagnostic["actual_pages"], 2)
        self.assertEqual(len(list((self.root / "overflow").glob("*.png"))), 2)
        self.assertFalse((self.root / "aligned").exists())

    def test_photo_evidence_requires_all_fixture_markers(self):
        from dossier_matrix_observations import PORTRAIT_SWATCHES, portrait_swatch_evidence
        pixels = np.full((100, 100, 3), 255, dtype=np.int16)
        for ix, color in enumerate(PORTRAIT_SWATCHES):
            self.assertFalse(portrait_swatch_evidence(pixels)["detected"])
            pixels[20:40, ix * 10:ix * 10 + 10] = color
        found = portrait_swatch_evidence(pixels)
        self.assertTrue(found["detected"])
        self.assertEqual(found["bbox_mm"], [0.0, 59.4, 63.0, 118.8])


class SaveReopenEvidenceTests(unittest.TestCase):
    @staticmethod
    def package(path, *tags, headers=(), footers=()):
        def controls(values):
            return "".join(
                f'<w:sdt><w:sdtPr><w:tag w:val="{tag}"/></w:sdtPr></w:sdt>' for tag in values
            )
        ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        rel_ns = "http://schemas.openxmlformats.org/package/2006/relationships"
        rel_types = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
        with ZipFile(path, "w") as archive:
            archive.writestr("word/document.xml", f'<w:document xmlns:w="{ns}">{controls(tags)}</w:document>')
            relations = []
            for root, kind, stories in (("hdr", "header", headers), ("ftr", "footer", footers)):
                for name, values in stories:
                    archive.writestr(f"word/{name}", f'<w:{root} xmlns:w="{ns}">{controls(values)}</w:{root}>')
                    relations.append(
                        f'<Relationship Id="Story{len(relations) + 1}" Type="{rel_types}{kind}" Target="{name}"/>'
                    )
            if relations:
                archive.writestr(
                    "word/_rels/document.xml.rels",
                    f'<Relationships xmlns="{rel_ns}">{"".join(relations)}</Relationships>',
                )
        return path

    @staticmethod
    def pdf(path, *texts):
        with fitz.open() as doc:
            for text in texts:
                doc.new_page().insert_text((30, 40), text)
            doc.save(path)
        return path

    def test_visible_pages_and_full_multiplicity_of_tags_accept_same_content(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            source = self.package(root / "before.docx", "sample", "sample", "photo")
            saved = self.package(root / "after.docx", "photo", "sample", "sample")
            before = self.pdf(root / "before.pdf", "Cover", "Letter", "CV")
            reopened = self.pdf(root / "after.pdf", "Cover", "Letter", "CV")
            self.assertTrue(parity.preview_roundtrip_result(source, saved, before, reopened)["pass"])

    def test_writer_list_extraction_keeps_bullets_and_words_strict(self):
        conventional = "Interests\n• Volleyball\n• Team sports"
        native = "Interests\n\uf0b7Volleyball\n\uf0b7Team sports"
        normalized = parity.normalize_pdf_text(conventional)
        self.assertEqual(normalized, parity.normalize_pdf_text(native))
        self.assertEqual(normalized, parity.normalize_pdf_text(native.replace("\uf0b7", "\uf0b7\n")))
        for changed in (
            "Interests\nVolleyball\n• Team sports",
            "Interests\n• Volleyball\n• Teamsports",
            "Interests\n• Team sports\n• Volleyball",
            "Interests\n• Volleyball\n• Hockey",
        ):
            with self.subTest(changed=changed):
                self.assertNotEqual(normalized, parity.normalize_pdf_text(changed))

    def test_header_and_footer_identity_survive_renaming_and_inherited_copy(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            source = self.package(
                root / "before.docx", "body",
                headers=[("cv-header.xml", ["address", "email"])],
                footers=[("letter-footer.xml", ["footer"])],
            )
            reopened = self.package(
                root / "after.docx", "body",
                headers=[("header8.xml", ["email", "address"])],
                footers=[("footer1.xml", ["footer"]), ("footer2.xml", ["footer"])],
            )
            pdf = self.pdf(root / "both.pdf", "Same text")
            result = parity.preview_roundtrip_result(source, reopened, pdf, pdf)
            self.assertTrue(result["pass"])
            self.assertEqual((result["header_tags_before"], result["header_tags_after"]), (2, 2))
            self.assertEqual((result["footer_tags_before"], result["footer_tags_after"]), (1, 2))

    def test_header_or_footer_tag_loss_fails_despite_equal_body_and_visible_text(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            source = self.package(
                root / "before.docx", "body",
                headers=[("cv-header.xml", ["address", "email"])],
                footers=[("letter-footer.xml", ["footer", "footer"])],
            )
            pdf = self.pdf(root / "both.pdf", "Same text")
            for header_tags, footer_tags, header_result in (
                (["address", "other"], ["footer", "footer"], False),
                (["address", "email"], ["footer"], True),
                (["address", "email"], ["footer", "footer", "extra"], True),
            ):
                with self.subTest(header_tags=header_tags, footer_tags=footer_tags):
                    reopened = self.package(
                        root / "after.docx", "body",
                        headers=[("header8.xml", header_tags)],
                        footers=[("footer1.xml", footer_tags)],
                    )
                    result = parity.preview_roundtrip_result(source, reopened, pdf, pdf)
                    self.assertFalse(result["pass"])
                    self.assertTrue(result["same_tags"])
                    self.assertTrue(result["same_visible_text"])
                    self.assertEqual(result["same_header_tags"], header_result)
                    self.assertNotEqual(result["retained_footer_tags"], header_result)

    def test_counter_and_same_page_text_reject_independent_changes(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            source = self.package(root / "before.docx", "sample", "other")
            same_count = self.package(root / "after.docx", "sample", "sample")
            before = self.pdf(root / "before.pdf", "Cover", "Letter", "CV")
            reopened = self.pdf(root / "after.pdf", "Cover", "Changed", "CV")
            tags = parity.preview_roundtrip_result(source, same_count, before, before)
            text = parity.preview_roundtrip_result(source, source, before, reopened)
            shorter = self.pdf(root / "shorter.pdf", "Cover", "Letter")
            missing = parity.preview_roundtrip_result(source, source, before, shorter)
            self.assertFalse(tags["pass"])
            self.assertFalse(tags["same_tags"])
            self.assertTrue(tags["same_visible_text"])
            self.assertFalse(text["pass"])
            self.assertTrue(text["same_tags"])
            self.assertFalse(missing["pass"])
            self.assertEqual(missing["pages_after"], 2)


class PortraitDiagnosticTests(unittest.TestCase):
    @staticmethod
    def docx(path):
        wp = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
        with ZipFile(path, "w") as archive:
            archive.writestr(
                "word/document.xml", f'<document xmlns:wp="{wp}">'
                '<wp:anchor><wp:extent cx="508000" cy="508000"/>'
                '<wp:docPr name="cv.person.photo"/></wp:anchor></document>',
            )
        return path

    @staticmethod
    def pdf(path, color="red", offset=0, overlap=False, ambiguous=False):
        pixels = BytesIO()
        Image.new("RGB", (40, 40), color).save(pixels, format="PNG")
        with fitz.open() as document:
            document.new_page()
            document.new_page()
            page = document.new_page()
            rect = fitz.Rect(40 + offset, 60, 80 + offset, 100)
            page.insert_image(rect, stream=pixels.getvalue())
            if ambiguous:
                page.insert_image(fitz.Rect(200, 60, 240, 100), stream=pixels.getvalue())
            page.insert_text((60 if overlap else 90, 80), "Address")
            document.save(path)
        return path

    def test_rounding_with_identical_portrait_and_clear_text_passes(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            docx = self.docx(root / "source.docx")
            before = self.pdf(root / "before.pdf")
            after = self.pdf(root / "reopened.pdf", offset=0.05)
            result = parity.preview_portrait_result(docx, before, after)
            self.assertTrue(result["pass"])
            self.assertTrue(result["same_cropped_image_and_mask"])
            self.assertEqual(result["overlapping_text_boxes_after"], 0)

    def test_detects_overlap_portrait_drift_or_ambiguous_image(self):
        with TemporaryDirectory() as work:
            root = Path(work)
            docx = self.docx(root / "source.docx")
            before = self.pdf(root / "before.pdf")
            overlap = self.pdf(root / "overlap.pdf", overlap=True)
            drift = self.pdf(root / "drift.pdf", offset=1)
            changed = self.pdf(root / "changed.pdf", color="blue")
            ambiguous = self.pdf(root / "ambiguous.pdf", ambiguous=True)
            for after in (overlap, drift, changed, ambiguous):
                with self.subTest(after=after):
                    self.assertFalse(parity.preview_portrait_result(docx, before, after)["pass"])
            self.assertEqual(
                parity.preview_portrait_result(docx, before, overlap)["overlapping_text_boxes_after"], 1,
            )


if __name__ == "__main__":
    unittest.main()
