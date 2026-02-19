from typing import Any, Literal

from pydantic import BaseModel, Field


class RiskFactor(BaseModel):
    name: str
    score: float
    risk: Literal["Low", "Medium", "High"]
    feedback: str
    evidence: str


class PolicyRuleResult(BaseModel):
    rule: str
    status: Literal["PASS", "WARN", "FAIL", "NA"]
    details: str | None = None
    points: float = 0.0


class PolicyResult(BaseModel):
    status: Literal["PASS", "WARN", "FAIL", "NA"]
    score: float = 0.0
    failed_rules: list[str] = Field(default_factory=list)
    breakdown: list[PolicyRuleResult] = Field(default_factory=list)


class ConsistencyCheck(BaseModel):
    check: str
    status: Literal["PASS", "WARN", "FAIL"]
    details: str


class ScoringBreakdown(BaseModel):
    llm_score: float
    policy_score: float
    consistency_score: float
    final_score: float
    weights: dict[str, float]


class VisaReviewResponse(BaseModel):
    # Core info
    extracted_profile: dict[str, Any]
    factors: list[RiskFactor]

    # Final decision
    overall_score: float
    overall_risk: Literal["Low", "Medium", "High"]
    summary: str

    # Actionable structure (added)
    strengths: list[str]
    weaknesses: list[str]
    recommendations: list[str]

    # Support outputs (visible and useful)
    consistency_checks: list[ConsistencyCheck] = Field(default_factory=list)
    policy_result: PolicyResult
    scoring: ScoringBreakdown

    # Optional metadata (safe to show)
    document_overview: list[dict[str, Any]] = Field(default_factory=list)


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


class VisaChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class VisaChatResponse(BaseModel):
    answer: str


# ---------- SOP Enhancement ----------

class SOPChangeSuggestion(BaseModel):
    id: str
    category: str   # "Clarity" | "Tone" | "Structure" | "Conciseness" | "Grammar" | "Opening" | "Closing"
    original: str   # exact substring from the source SOP
    suggested: str  # replacement text
    reason: str     # short explanation


class SOPEnhanceResponse(BaseModel):
    original_text: str              # original SOP text (for frontend preview rebuild)
    enhanced_full: str              # fully-enhanced version (all suggestions applied)
    suggestions: list[SOPChangeSuggestion]
    summary: str                    # one-paragraph summary of what was improved


class SOPEnhanceRequest(BaseModel):
    sop_text: str = Field(min_length=10, max_length=20000)
    focus: str = Field(default="all")   # "all" | "clarity" | "tone" | "structure" | "conciseness" | "grammar"