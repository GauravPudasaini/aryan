from typing import Any, Literal

from pydantic import BaseModel, Field


class RiskFactor(BaseModel):
    name: str
    score: float
    risk: Literal["Low", "Medium", "High"]
    feedback: str
    evidence: str


class RuleBreakdownItem(BaseModel):
    rule: str
    status: Literal["PASS", "WARN", "FAIL", "NA"]
    details: str | None = None
    points: float = 0.0


class RulesResult(BaseModel):
    status: Literal["PASS", "WARN", "FAIL", "NA"]
    score: float = 0.0
    failed_rules: list[str] = Field(default_factory=list)
    breakdown: list[RuleBreakdownItem] = Field(default_factory=list)


class VisaReviewResponse(BaseModel):
    extracted_profile: dict[str, Any] = Field(default_factory=dict)
    document_overview: list[dict[str, Any]] = Field(default_factory=list)
    factors: list[RiskFactor] = Field(default_factory=list)

    overall_score: float = 0.0
    overall_risk: Literal["Low", "Medium", "High"] = "Medium"
    summary: str = ""

    # ✅ IMPORTANT: give defaults so missing fields don't crash
    next_actions: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)

    # If you still have these in frontend output
    rules_result: RulesResult | None = None
    consistency_checks: list[dict[str, Any]] = Field(default_factory=list)
    scoring: dict[str, Any] = Field(default_factory=dict)


class SOPDimension(BaseModel):
    name: str
    score: float
    feedback: str


class SOPAnalyzeResponse(BaseModel):
    overall_score: float = 0.0
    source_document: dict[str, Any] | None = None
    summary: str = ""
    dimensions: list[SOPDimension] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    weaknesses: list[str] = Field(default_factory=list)
    improvements: list[str] = Field(default_factory=list)


class SOPEnhanceSuggestion(BaseModel):
    id: str
    category: str
    original: str
    suggested: str
    reason: str


class SOPEnhanceResponse(BaseModel):
    original_text: str = ""
    enhanced_full: str = ""
    summary: str = ""
    suggestions: list[SOPEnhanceSuggestion] = Field(default_factory=list)


class VisaChatRequest(BaseModel):
    message: str = Field(min_length=1)


class VisaChatResponse(BaseModel):
    answer: str