from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


AUTHOR = "alidr2"
ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT / "fixtures"
TMP = ROOT / "tmp" / "pdfs"
PDF_PATH = FIXTURES / "synthetic-resume.pdf"
JPEG_PATH = FIXTURES / "synthetic-credential.jpg"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def create_pdf() -> None:
    TMP.mkdir(parents=True, exist_ok=True)
    source = TMP / "synthetic-resume-source.pdf"
    page = canvas.Canvas(str(source), pagesize=A4)
    page.setAuthor(AUTHOR)
    page.setTitle("")
    page.setSubject("")
    page.setKeywords("")
    width, height = A4
    page.setFillColorRGB(0.14, 0.42, 0.81)
    page.rect(0, height - 110, width, 110, fill=1, stroke=0)
    page.setFillColorRGB(1, 1, 1)
    page.setFont("Helvetica-Bold", 22)
    page.drawString(54, height - 68, "SYNTHETIC RECOVERY DRILL")
    page.setFillColorRGB(0.09, 0.2, 0.3)
    page.setFont("Helvetica-Bold", 18)
    page.drawString(54, height - 160, "Sample clinical resume")
    page.setFont("Helvetica", 11)
    lines = [
        "No real person, identity, contact detail, license, or employment record.",
        "Role: Registered nurse - synthetic fixture",
        "City: Tehran - synthetic fixture",
        "Experience: 4 years - synthetic fixture",
        "Purpose: private-file restore and checksum verification only",
    ]
    y = height - 195
    for line in lines:
        page.drawString(54, y, line)
        y -= 27
    page.setFillColorRGB(0.09, 0.53, 0.42)
    page.roundRect(54, y - 34, 310, 34, 8, fill=1, stroke=0)
    page.setFillColorRGB(1, 1, 1)
    page.setFont("Helvetica-Bold", 11)
    page.drawString(70, y - 22, "SAFE FIXTURE - NOT A REAL RESUME")
    page.showPage()
    page.save()

    reader = PdfReader(str(source))
    writer = PdfWriter()
    writer.clone_document_from_reader(reader)
    original = reader.metadata or {}
    writer.add_metadata(
        {
            "/Author": AUTHOR,
            "/LastModifiedBy": AUTHOR,
            "/Title": "",
            "/Subject": "",
            "/Keywords": "",
            "/Creator": str(original.get("/Creator", "ReportLab")),
            "/Producer": str(original.get("/Producer", "ReportLab PDF Library")),
            "/CreationDate": str(original.get("/CreationDate", "")),
            "/ModDate": str(original.get("/ModDate", "")),
        }
    )
    with PDF_PATH.open("wb") as stream:
        writer.write(stream)


def create_jpeg() -> None:
    image = Image.new("RGB", (960, 540), (246, 251, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 960, 112), fill=(36, 107, 206))
    draw.text((52, 42), "SYNTHETIC RECOVERY DRILL", fill="white")
    draw.rectangle((52, 170, 908, 452), outline=(36, 107, 206), width=4)
    draw.text((88, 220), "NO REAL IDENTITY OR CREDENTIAL", fill=(23, 50, 77))
    draw.text((88, 285), "Fixture: professional credential image", fill=(23, 50, 77))
    draw.text((88, 340), "Use: checksum and private-file restore verification", fill=(23, 50, 77))
    exif = Image.Exif()
    exif[315] = AUTHOR
    image.save(JPEG_PATH, format="JPEG", quality=88, optimize=True, exif=exif)


def verify_pdf() -> None:
    reader = PdfReader(str(PDF_PATH))
    metadata = reader.metadata or {}
    assert len(reader.pages) == 1
    assert metadata.get("/Author") == AUTHOR
    assert metadata.get("/LastModifiedBy") == AUTHOR
    assert metadata.get("/Title", "") == ""
    assert metadata.get("/Subject", "") == ""
    assert "/JavaScript" not in reader.trailer["/Root"]


def write_manifest() -> None:
    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    manifest = {
        "author": AUTHOR,
        "last_modified_by": AUTHOR,
        "generated_at": generated_at,
        "environment": "karibeyabi-salamat-drill",
        "contains_real_personal_data": False,
        "files": [
            {
                "object_key": "drill/fixtures/synthetic-resume.pdf",
                "path": PDF_PATH.name,
                "content_type": "application/pdf",
                "size_bytes": PDF_PATH.stat().st_size,
                "sha256": sha256(PDF_PATH),
            },
            {
                "object_key": "drill/fixtures/synthetic-credential.jpg",
                "path": JPEG_PATH.name,
                "content_type": "image/jpeg",
                "size_bytes": JPEG_PATH.stat().st_size,
                "sha256": sha256(JPEG_PATH),
            },
        ],
    }
    (FIXTURES / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def verify_existing_manifest() -> None:
    manifest_path = FIXTURES / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest["author"] == AUTHOR
    assert manifest["last_modified_by"] == AUTHOR
    assert manifest["contains_real_personal_data"] is False
    for item in manifest["files"]:
        path = FIXTURES / item["path"]
        assert path.exists()
        assert item["object_key"].startswith("drill/fixtures/")
        assert item["size_bytes"] == path.stat().st_size
        assert item["sha256"] == sha256(path)
    image = Image.open(JPEG_PATH)
    assert image.getexif().get(315) == AUTHOR


def main() -> None:
    FIXTURES.mkdir(parents=True, exist_ok=True)
    expected = [PDF_PATH, JPEG_PATH, FIXTURES / "manifest.json"]
    if all(path.exists() for path in expected):
        verify_pdf()
        verify_existing_manifest()
        return
    if any(path.exists() for path in expected):
        raise RuntimeError("Incomplete fixture set; review it before any regeneration.")
    create_pdf()
    create_jpeg()
    verify_pdf()
    write_manifest()
    verify_existing_manifest()


if __name__ == "__main__":
    main()
