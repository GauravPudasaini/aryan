import json
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .file_parser import parse_document_bytes
from .schemas import SOPAnalyzeResponse, SOPEnhanceRequest, SOPEnhanceResponse, VisaChatRequest, VisaChatResponse, VisaReviewResponse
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


def _policies_dir() -> Path:
    # backend/app/main.py -> backend/policies
    return Path(__file__).resolve().parents[1] / "policies"


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/policy/list")
def policy_list() -> list[str]:
    """Return a list of selectable policy versions for the UI."""
    base = _policies_dir()
    out: list[str] = []

    if base.exists():
        # Keep current_policy.txt as an option (LLM-extracted rules), but don't make it the UI default.
        if (base / "current_policy.txt").exists():
            out.append("current_policy.txt")

        for p in sorted(base.glob("*.json")):
            try:
                data = json.loads(p.read_text(encoding="utf-8", errors="ignore"))
                label = data.get("policy_version") if isinstance(data, dict) else None
                out.append(str(label or p.name))
            except Exception:
                out.append(p.name)

    return out


@app.post("/api/visa-review", response_model=VisaReviewResponse)
async def visa_review(
    transcript: UploadFile = File(...),
    bank_statement: UploadFile = File(...),
    english_proficiency_test: UploadFile = File(...),
    coe: UploadFile = File(...),
    policy_version: str | None = Query(default=None),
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

        result = llm_service.analyze_visa_documents(
            transcript=transcript_parsed.extracted_text,
            bank_statement=bank_parsed.extracted_text,
            english_proficiency_test=english_parsed.extracted_text,
            coe=coe_parsed.extracted_text,
            policy_version=policy_version,
        )

        result["document_overview"] = [
            {"type": "Transcript", "filename": transcript_parsed.filename, "extension": transcript_parsed.extension, "extracted_chars": transcript_parsed.extracted_chars},
            {"type": "Bank Statement", "filename": bank_parsed.filename, "extension": bank_parsed.extension, "extracted_chars": bank_parsed.extracted_chars},
            {"type": "English Proficiency Test", "filename": english_parsed.filename, "extension": english_parsed.extension, "extracted_chars": english_parsed.extracted_chars},
            {"type": "COE", "filename": coe_parsed.filename, "extension": coe_parsed.extension, "extracted_chars": coe_parsed.extracted_chars},
        ]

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


@app.post("/api/sop-enhance", response_model=SOPEnhanceResponse)
async def sop_enhance(
    sop_document: UploadFile = File(...),
    focus: str = Query(default="all"),
) -> SOPEnhanceResponse:
    try:
        llm_service = _get_llm_service()
        sop_parsed = parse_document_bytes(sop_document.filename or "sop", await sop_document.read())
        result = llm_service.enhance_sop(sop_parsed.extracted_text, focus=focus)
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