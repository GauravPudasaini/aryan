import json

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .file_parser import parse_document_bytes
from .schemas import (
    SOPAnalyzeResponse,
    SOPEnhanceResponse,
    VisaChatRequest,
    VisaChatResponse,
    VisaReviewResponse,
)
from .services import LLMService

app = FastAPI(title="AI Visa Reviewer API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_llm_service: LLMService | None = None
_llm_service_error: str | None = None


def _get_llm_service() -> LLMService:
    global _llm_service, _llm_service_error
    if _llm_service is not None:
        return _llm_service

    if _llm_service_error is None:
        try:
            _llm_service = LLMService()
            return _llm_service
        except Exception as exc:
            _llm_service_error = str(exc) or "LLM service unavailable"

    raise HTTPException(
        status_code=503,
        detail=_llm_service_error
        or "LLM service unavailable. Configure AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY, AZURE_DEPLOYMENT.",
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/visa-review", response_model=VisaReviewResponse)
async def visa_review(
    transcript: UploadFile = File(...),
    bank_statement: UploadFile = File(...),
    english_proficiency_test: UploadFile = File(...),
    coe: UploadFile = File(...),
    passport: UploadFile | None = File(default=None),
    citizenship: UploadFile | None = File(default=None),
) -> VisaReviewResponse:
    try:
        llm_service = _get_llm_service()

        transcript_parsed = parse_document_bytes(transcript.filename or "transcript", await transcript.read())
        bank_parsed = parse_document_bytes(bank_statement.filename or "bank_statement", await bank_statement.read())
        english_parsed = parse_document_bytes(
            english_proficiency_test.filename or "english_proficiency_test",
            await english_proficiency_test.read(),
        )
        coe_parsed = parse_document_bytes(coe.filename or "coe", await coe.read())

        passport_text = ""
        passport_parsed = None
        if passport and passport.filename:
            passport_parsed = parse_document_bytes(passport.filename, await passport.read())
            passport_text = passport_parsed.extracted_text

        citizenship_text = ""
        citizenship_parsed = None
        if citizenship and citizenship.filename:
            citizenship_parsed = parse_document_bytes(citizenship.filename, await citizenship.read())
            citizenship_text = citizenship_parsed.extracted_text

        # Build per-document image dict for vision-capable analysis
        document_images: dict[str, str] = {}
        if transcript_parsed.is_image and transcript_parsed.image_b64:
            document_images["transcript"] = transcript_parsed.image_b64
        if bank_parsed.is_image and bank_parsed.image_b64:
            document_images["bank_statement"] = bank_parsed.image_b64
        if english_parsed.is_image and english_parsed.image_b64:
            document_images["english_proficiency_test"] = english_parsed.image_b64
        if coe_parsed.is_image and coe_parsed.image_b64:
            document_images["coe"] = coe_parsed.image_b64
        if passport_parsed and passport_parsed.is_image and passport_parsed.image_b64:
            document_images["passport"] = passport_parsed.image_b64
        if citizenship_parsed and citizenship_parsed.is_image and citizenship_parsed.image_b64:
            document_images["citizenship"] = citizenship_parsed.image_b64

        result = llm_service.analyze_visa_documents(
            transcript=transcript_parsed.extracted_text,
            bank_statement=bank_parsed.extracted_text,
            english_proficiency_test=english_parsed.extracted_text,
            coe=coe_parsed.extracted_text,
            passport=passport_text,
            citizenship=citizenship_text,
            document_images=document_images or None,
        )

        doc_overview = [
            {
                "type": "Transcript",
                "filename": transcript_parsed.filename,
                "extension": transcript_parsed.extension,
                "extracted_chars": transcript_parsed.extracted_chars,
                "is_image": transcript_parsed.is_image,
            },
            {
                "type": "Bank Statement",
                "filename": bank_parsed.filename,
                "extension": bank_parsed.extension,
                "extracted_chars": bank_parsed.extracted_chars,
                "is_image": bank_parsed.is_image,
            },
            {
                "type": "English Proficiency Test",
                "filename": english_parsed.filename,
                "extension": english_parsed.extension,
                "extracted_chars": english_parsed.extracted_chars,
                "is_image": english_parsed.is_image,
            },
            {
                "type": "CoE",
                "filename": coe_parsed.filename,
                "extension": coe_parsed.extension,
                "extracted_chars": coe_parsed.extracted_chars,
                "is_image": coe_parsed.is_image,
            },
        ]
        if passport_parsed:
            doc_overview.append({
                "type": "Passport",
                "filename": passport_parsed.filename,
                "extension": passport_parsed.extension,
                "extracted_chars": passport_parsed.extracted_chars,
                "is_image": passport_parsed.is_image,
            })
        if citizenship_parsed:
            doc_overview.append({
                "type": "Citizenship / Identity Document",
                "filename": citizenship_parsed.filename,
                "extension": citizenship_parsed.extension,
                "extracted_chars": citizenship_parsed.extracted_chars,
                "is_image": citizenship_parsed.is_image,
            })

        result["document_overview"] = doc_overview

        return VisaReviewResponse(**result)

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Visa analysis failed: {exc}") from exc


@app.post("/api/sop-analyze", response_model=SOPAnalyzeResponse)
async def sop_analyze(sop_document: UploadFile = File(...)) -> SOPAnalyzeResponse:
    try:
        llm_service = _get_llm_service()
        sop_parsed = parse_document_bytes(sop_document.filename or "sop", await sop_document.read())
        result = llm_service.analyze_sop(
            sop_parsed.extracted_text,
            image_b64=sop_parsed.image_b64 if sop_parsed.is_image else None,
        )

        result["source_document"] = {
            "filename": sop_parsed.filename,
            "extension": sop_parsed.extension,
            "extracted_chars": sop_parsed.extracted_chars,
            "is_image": sop_parsed.is_image,
        }

        return SOPAnalyzeResponse(**result)

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"SOP analysis failed: {exc}") from exc


@app.post("/api/sop-enhance", response_model=SOPEnhanceResponse)
async def sop_enhance(
    sop_document: UploadFile = File(...),
    focus: str = Query(default="all"),
) -> SOPEnhanceResponse:
    try:
        llm_service = _get_llm_service()
        sop_parsed = parse_document_bytes(sop_document.filename or "sop", await sop_document.read())
        result = llm_service.enhance_sop(
            sop_parsed.extracted_text,
            focus=focus,
            image_b64=sop_parsed.image_b64 if sop_parsed.is_image else None,
        )
        result["original_text"] = sop_parsed.extracted_text or ""
        return SOPEnhanceResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"SOP enhancement failed: {exc}") from exc


@app.post("/api/visa-chat", response_model=VisaChatResponse)
async def visa_chat(payload: VisaChatRequest) -> VisaChatResponse:
    try:
        llm_service = _get_llm_service()
        answer = llm_service.answer_visa_question(payload.message)
        return VisaChatResponse(answer=answer)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Visa chat failed: {exc}") from exc


def _sse_pack(data: str, event: str | None = None) -> str:
    msg = ""
    if event:
        msg += f"event: {event}\n"
    lines = (data or "").splitlines() or [""]
    for ln in lines:
        msg += f"data: {ln}\n"
    msg += "\n"
    return msg


@app.post("/api/visa-chat/stream")
async def visa_chat_stream(payload: VisaChatRequest) -> StreamingResponse:
    def gen():
        try:
            llm_service = _get_llm_service()
            for chunk in llm_service.stream_visa_answer(payload.message):
                yield _sse_pack(chunk)
            yield _sse_pack("[DONE]")
        except Exception as exc:
            yield _sse_pack(json.dumps({"error": str(exc)}), event="error")

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache"},
    )