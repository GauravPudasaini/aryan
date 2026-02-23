from typing import Any


def _to_float(x: Any) -> float | None:
    try:
        if x is None:
            return None
        return float(x)
    except Exception:
        return None


def _to_int(x: Any) -> int | None:
    try:
        if x is None:
            return None
        return int(float(x))
    except Exception:
        return None


# ------------------------------
# Hardcoded rules (Australia demo)
# ------------------------------
DEFAULT_RULES = {
    # English (minimum overall)
    "min_english_overall": 6.0,  # works as IELTS-like scale; for PTE/TOEFL map in extractor later

    # Bank statement (months)
    "min_bank_statement_months": 3,

    # Funds (avg balance in NPR for demo) - OPTIONAL
    "min_avg_balance_npr": 1500000,  # 1.5M NPR demo threshold

    # GPA (optional)
    "min_gpa": 2.8,  # on 4.0 scale demo threshold

    # Study gap max (optional)
    "max_study_gap_years": 4,
}


def evaluate_rules(facts: dict[str, Any], consistency_checks: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Returns:
      {
        "status": "PASS|WARN|FAIL",
        "score": 0-100,
        "failed_rules": [...],
        "breakdown": [{rule,status,details,points}]
      }
    """

    english = facts.get("english_proficiency") or {}
    bank = facts.get("bank_statement") or {}
    transcript = facts.get("transcript") or {}

    breakdown: list[dict[str, Any]] = []
    failed: list[str] = []
    score = 0.0

    def add(rule: str, points: float, status: str, details: str | None = None):
        nonlocal score
        breakdown.append(
            {"rule": rule, "status": status, "details": details, "points": points if status == "PASS" else 0.0}
        )
        if status == "PASS":
            score += points
        elif status == "FAIL":
            failed.append(rule)

    # Points must sum to 100
    PTS_ENGLISH = 30
    PTS_BANK_MONTHS = 20
    PTS_AVG_BAL = 20
    PTS_GPA = 20
    PTS_NAME_MATCH = 10

    # ---------------- English ----------------
    min_eng = _to_float(DEFAULT_RULES.get("min_english_overall"))
    overall = _to_float(
        english.get("overall")
        or english.get("overall_score")
        or english.get("overall_band")
        or english.get("average_band")
        or english.get("total")
        or english.get("total_score")
    )

    if overall is None:
        add(f"English overall >= {min_eng}", PTS_ENGLISH, "FAIL", "Overall English score not extracted")
    elif overall >= (min_eng or 0):
        add(f"English overall >= {min_eng}", PTS_ENGLISH, "PASS", f"overall={overall}")
    else:
        add(f"English overall >= {min_eng}", PTS_ENGLISH, "FAIL", f"overall={overall}")

    # ---------------- Bank months ----------------
    min_months = _to_int(DEFAULT_RULES.get("min_bank_statement_months"))
    months = _to_int(bank.get("statement_months"))

    if months is None:
        add(f"Bank statement coverage >= {min_months} months", PTS_BANK_MONTHS, "FAIL", "statement_months not extracted")
    elif months >= (min_months or 0):
        add(f"Bank statement coverage >= {min_months} months", PTS_BANK_MONTHS, "PASS", f"months={months}")
    else:
        add(f"Bank statement coverage >= {min_months} months", PTS_BANK_MONTHS, "FAIL", f"months={months}")

    # ---------------- Avg balance ----------------
    min_avg = _to_float(DEFAULT_RULES.get("min_avg_balance_npr"))
    avg_bal = _to_float(bank.get("avg_balance"))

    # If avg balance is missing, don't fail hard — WARN
    if avg_bal is None:
        add(f"Average balance >= {int(min_avg or 0)} NPR", PTS_AVG_BAL, "WARN", "avg_balance not extracted")
    elif avg_bal >= (min_avg or 0):
        add(f"Average balance >= {int(min_avg or 0)} NPR", PTS_AVG_BAL, "PASS", f"avg_balance={avg_bal}")
    else:
        add(f"Average balance >= {int(min_avg or 0)} NPR", PTS_AVG_BAL, "FAIL", f"avg_balance={avg_bal}")

    # ---------------- GPA ----------------
    min_gpa = _to_float(DEFAULT_RULES.get("min_gpa"))
    gpa = _to_float(transcript.get("gpa"))

    if gpa is None:
        add(f"GPA >= {min_gpa}", PTS_GPA, "WARN", "GPA not extracted")
    elif gpa >= (min_gpa or 0):
        add(f"GPA >= {min_gpa}", PTS_GPA, "PASS", f"gpa={gpa}")
    else:
        add(f"GPA >= {min_gpa}", PTS_GPA, "FAIL", f"gpa={gpa}")

    # ---------------- Name consistency (from checks) ----------------
    name_status = next((c.get("status") for c in consistency_checks if c.get("check") == "Name Match"), None)
    if name_status == "PASS":
        add("Names consistent across documents", PTS_NAME_MATCH, "PASS", "Name Match = PASS")
    elif name_status == "FAIL":
        add("Names consistent across documents", PTS_NAME_MATCH, "FAIL", "Name Match = FAIL")
    else:
        add("Names consistent across documents", PTS_NAME_MATCH, "WARN", "Name Match not confident")

    score = max(0.0, min(100.0, score))

    # status
    if len(failed) == 0:
        status = "PASS"
    elif len(failed) <= 2:
        status = "WARN"
    else:
        status = "FAIL"

    return {"status": status, "score": score, "failed_rules": failed, "breakdown": breakdown}