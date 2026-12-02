"""Regression checks for explicit Writer runtime selection."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.parse import unquote, urlparse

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


if __name__ == "__main__":
    unittest.main()
