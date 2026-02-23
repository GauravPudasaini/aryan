from __future__ import annotations

import base64
import io
import re
from dataclasses import dataclass

from docx import Document
from pypdf import PdfReader


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}
MIME_TYPES: dict[str, str] = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
}
SUPPORTED_EXTENSIONS = {".txt", ".pdf", ".docx"} | IMAGE_EXTENSIONS
MAX_TEXT_CHARS_PER_FILE = 16000


@dataclass
class ParsedDocument:
    filename: str
    extension: str
    extracted_text: str
    extracted_chars: int
    is_image: bool = False
    image_b64: str | None = None  # data URL e.g. "data:image/jpeg;base64,..."


def _normalize_whitespace(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_pdf_text(file_bytes: bytes) -> str:
    reader = PdfReader(io.BytesIO(file_bytes))
    pages = [page.extract_text() or "" for page in reader.pages]
    return "\n".join(pages)


def _extract_docx_text(file_bytes: bytes) -> str:
    document = Document(io.BytesIO(file_bytes))
    paragraphs = [paragraph.text for paragraph in document.paragraphs]
    return "\n".join(paragraphs)


def _extract_txt_text(file_bytes: bytes) -> str:
    return file_bytes.decode("utf-8", errors="ignore")


def _build_image_data_url(file_bytes: bytes, extension: str) -> str:
    mime = MIME_TYPES.get(extension, "image/jpeg")
    b64 = base64.b64encode(file_bytes).decode("utf-8")
    return f"data:{mime};base64,{b64}"


def parse_document_bytes(filename: str, file_bytes: bytes) -> ParsedDocument:
    lowered = filename.lower()
    extension = "." + lowered.rsplit(".", 1)[-1] if "." in lowered else ""

    if extension not in SUPPORTED_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise ValueError(f"Unsupported file type for {filename}. Supported: {supported}")

    # ---- Image: return base64 data URL, no text extraction ----
    if extension in IMAGE_EXTENSIONS:
        image_b64 = _build_image_data_url(file_bytes, extension)
        return ParsedDocument(
            filename=filename,
            extension=extension,
            extracted_text="",
            extracted_chars=0,
            is_image=True,
            image_b64=image_b64,
        )

    # ---- Text-based documents ----
    if extension == ".pdf":
        raw_text = _extract_pdf_text(file_bytes)
    elif extension == ".docx":
        raw_text = _extract_docx_text(file_bytes)
    else:
        raw_text = _extract_txt_text(file_bytes)

    normalized = _normalize_whitespace(raw_text)
    if not normalized:
        raise ValueError(f"No readable text found in {filename}")

    clipped = normalized[:MAX_TEXT_CHARS_PER_FILE]
    return ParsedDocument(
        filename=filename,
        extension=extension,
        extracted_text=clipped,
        extracted_chars=len(clipped),
    )
