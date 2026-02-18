from __future__ import annotations

import io
import re
from dataclasses import dataclass

from docx import Document
from pypdf import PdfReader


SUPPORTED_EXTENSIONS = {".txt", ".pdf", ".docx"}
MAX_TEXT_CHARS_PER_FILE = 16000


@dataclass
class ParsedDocument:
    filename: str
    extension: str
    extracted_text: str
    extracted_chars: int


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


def parse_document_bytes(filename: str, file_bytes: bytes) -> ParsedDocument:
    lowered = filename.lower()
    extension = "." + lowered.rsplit(".", 1)[-1] if "." in lowered else ""

    if extension not in SUPPORTED_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise ValueError(f"Unsupported file type for {filename}. Supported: {supported}")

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
