"""Find the exact decoded original photo pixels in the DOCX package."""
import io
import json
import posixpath
import xml.etree.ElementTree as ET
import sys
from zipfile import ZipFile
from PIL import Image

with Image.open(sys.argv[2]) as photo:
    size = photo.size
    pixels = photo.convert("RGB").tobytes()
matches = 0
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"

with ZipFile(sys.argv[1]) as package:
    # A copied but orphaned bitmap is not evidence that a document retained its photo.
    document = ET.fromstring(package.read("word/document.xml"))
    rels = ET.fromstring(package.read("word/_rels/document.xml.rels"))
    refs = {
        value
        for element in document.iter()
        if element.tag.rsplit("}", 1)[-1] in {"blip", "imagedata", "fill"}
        for key, value in element.attrib.items()
        if key in {f"{{{REL}}}embed", f"{{{REL}}}id"}
    }
    parts = set()
    for relation in rels.findall(f"{{{PKG}}}Relationship"):
        if (
            relation.get("Id") in refs
            and relation.get("Type") == REL + "/image"
            and relation.get("TargetMode") != "External"
        ):
            target = relation.get("Target", "")
            part = target.lstrip("/") if target.startswith("/") else posixpath.normpath(
                posixpath.join("word", target)
            )
            if part.startswith("word/media/"):
                parts.add(part)
    for part in parts:
        try:
            with Image.open(io.BytesIO(package.read(part))) as image:
                matches += int(image.size == size and image.convert("RGB").tobytes() == pixels)
        except OSError:
            continue
print(json.dumps({"matches": matches, "size": size}))
