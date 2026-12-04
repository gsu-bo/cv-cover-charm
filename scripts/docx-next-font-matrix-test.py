"""Exercise the font probe reader against minimal, synthetic PDFs."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import fitz

from importlib.util import module_from_spec, spec_from_file_location


spec = spec_from_file_location(
    "font_matrix", Path(__file__).with_name("docx-next-font-matrix.py")
)
matrix = module_from_spec(spec)
spec.loader.exec_module(matrix)


class FontMatrixReaderTest(unittest.TestCase):
    sample = {"id": "REGULAR", "start": "START", "end": "END", "text": "Käse, Öl und Grüsse"}

    def measure(self, *pages):
        with TemporaryDirectory() as directory:
            output = Path(directory) / "sample.pdf"
            with fitz.open() as document:
                for rows in pages:
                    page = document.new_page()
                    for y, text, font in rows:
                        page.insert_text((30, y), text, fontname=font)
                document.save(output)
            return matrix.pdf_metrics(output, [self.sample])

    def test_reports_rendered_faces_baseline_and_page_boundary(self):
        result = self.measure(
            [(30, "START Käse, Öl", "hebo"), (43, "und", "hebo")],
            [(45, "Grüsse END", "hebo")],
        )
        self.assertEqual(result["pages"], 2)
        self.assertEqual(result["samples"]["REGULAR"]["baseline_step_pt"], 13.0)
        self.assertEqual(result["samples"]["REGULAR"]["pages"], [1, 2])
        self.assertEqual(result["samples"]["REGULAR"]["faces"], ["Helvetica-Bold"])
        self.assertEqual(result["samples"]["REGULAR"]["bold_italic_pdf_flags"], [(True, False)])

    def test_rejects_dropped_accents(self):
        with self.assertRaisesRegex(ValueError, "sample text changed"):
            self.measure([(30, "START Kase, Öl", "helv"), (43, "und Grüsse END", "helv")])

    def test_rejects_duplicate_start(self):
        with self.assertRaisesRegex(ValueError, "missing, repeated or inverted"):
            self.measure(
                [(30, "START Käse, Öl", "helv"), (43, "START und Grüsse END", "helv")]
            )

    def test_detects_changed_wrap_with_same_line_count_and_text(self):
        shorter = self.measure([(30, "START Käse,", "helv"), (43, "Öl und Grüsse END", "helv")])
        longer = self.measure([(30, "START Käse, Öl", "helv"), (43, "und Grüsse END", "helv")])
        a, b = (r["samples"]["REGULAR"] for r in (shorter, longer))
        self.assertEqual(a["lines"], b["lines"])
        self.assertNotEqual(a["wrap_sha256"], b["wrap_sha256"])


if __name__ == "__main__":
    unittest.main()
