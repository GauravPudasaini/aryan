from typing import Any, Literal

from pydantic import BaseModel, Field


class VisaReviewRequest(BaseModel):
    transcript: str = Field(min_length=1)
    bank_statement: str = Field(min_length=1)
    english_proficiency_test: str = Field(min_length=1)
    coe: str = Field(min_length=1)


class SOPAnalyzeRequest(BaseModel):
    sop_text: str = Field(min_length=1)


class RiskFactor(BaseModel):
    name: str
    score: float
    risk: Literal["Low", "Medium", "High"]
    feedback: str
    evidence: str


class VisaReviewResponse(BaseModel):
    extracted_profile: dict[str, Any]
    document_overview: list[dict[str, Any]] = Field(default_factory=list)
    factors: list[RiskFactor]
    overall_score: float
    overall_risk: Literal["Low", "Medium", "High"]
    summary: str
    next_actions: list[str]


class SOPDimension(BaseModel):
    name: str
    score: float
    feedback: str


class SOPAnalyzeResponse(BaseModel):
    overall_score: float
    source_document: dict[str, Any] | None = None
    summary: str
    dimensions: list[SOPDimension]
    strengths: list[str]
    weaknesses: list[str]
    improvements: list[str]
