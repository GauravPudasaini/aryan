from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .schemas import (
    SOPAnalyzeResponse,
    VisaReviewResponse,
)
from .file_parser import parse_document_bytes
from .services import LLMService


app = FastAPI(title="AI Visa Reviewer API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

llm_service = LLMService()


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/visa-review", response_model=VisaReviewResponse)
async def visa_review(
    transcript: UploadFile = File(...),
    bank_statement: UploadFile = File(...),
    english_proficiency_test: UploadFile = File(...),
    coe: UploadFile = File(...),
) -> VisaReviewResponse:
    try:
        transcript_parsed = parse_document_bytes(transcript.filename or "transcript", await transcript.read())
        bank_parsed = parse_document_bytes(bank_statement.filename or "bank_statement", await bank_statement.read())
        english_parsed = parse_document_bytes(
            english_proficiency_test.filename or "english_proficiency_test",
            await english_proficiency_test.read(),
        )
        coe_parsed = parse_document_bytes(coe.filename or "coe", await coe.read())

        result = llm_service.analyze_visa_documents(
            transcript=transcript_parsed.extracted_text,
            bank_statement=bank_parsed.extracted_text,
            english_proficiency_test=english_parsed.extracted_text,
            coe=coe_parsed.extracted_text,
        )
        result["document_overview"] = [
            {
                "type": "Transcript",
                "filename": transcript_parsed.filename,
                "extension": transcript_parsed.extension,
                "extracted_chars": transcript_parsed.extracted_chars,
            },
            {
                "type": "Bank Statement",
                "filename": bank_parsed.filename,
                "extension": bank_parsed.extension,
                "extracted_chars": bank_parsed.extracted_chars,
            },
            {
                "type": "English Proficiency Test",
                "filename": english_parsed.filename,
                "extension": english_parsed.extension,
                "extracted_chars": english_parsed.extracted_chars,
            },
            {
                "type": "COE",
                "filename": coe_parsed.filename,
                "extension": coe_parsed.extension,
                "extracted_chars": coe_parsed.extracted_chars,
            },
        ]
        return VisaReviewResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Visa analysis failed: {exc}") from exc


@app.post("/api/sop-analyze", response_model=SOPAnalyzeResponse)
async def sop_analyze(sop_document: UploadFile = File(...)) -> SOPAnalyzeResponse:
    try:
        sop_parsed = parse_document_bytes(sop_document.filename or "sop", await sop_document.read())
        result = llm_service.analyze_sop(sop_parsed.extracted_text)
        result["source_document"] = {
            "filename": sop_parsed.filename,
            "extension": sop_parsed.extension,
            "extracted_chars": sop_parsed.extracted_chars,
        }
        return SOPAnalyzeResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"SOP analysis failed: {exc}") from exc
