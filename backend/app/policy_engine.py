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


def evaluate_policy(rules: dict[str, Any], facts: dict[str, Any], consistency_checks: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Returns:
      {
        "status": "PASS|WARN|FAIL|NA",
        "score": 0-100,
        "failed_rules": [..],
        "breakdown": [{rule,status,details,points}]
      }
    """
    if not rules:
        return {"status": "NA", "score": 0.0, "failed_rules": ["No policy rules loaded"], "breakdown": []}

    english = facts.get("english_proficiency") or {}
    bank = facts.get("bank_statement") or {}
    transcript = facts.get("transcript") or {}
    coe = facts.get("coe") or {}

    breakdown: list[dict[str, Any]] = []
    failed: list[str] = []
    score = 0.0

    def add(rule: str, points: float, status: str, details: str | None = None):
        nonlocal score
        breakdown.append({"rule": rule, "status": status, "details": details, "points": points if status == "PASS" else 0.0})
        if status == "PASS":
            score += points
        elif status == "FAIL":
            failed.append(rule)

    # weights inside policy_score (sum to 100)
    # keep it simple and defensible
    pts_ielts = 30
    pts_bank_months = 20
    pts_bank_balance = 25
    pts_gpa = 15
    pts_name_match = 10

    # IELTS overall
    min_ielts = _to_float(rules.get("min_ielts_overall"))
    overall = _to_float(english.get("overall"))
    if min_ielts is None:
        add("Minimum IELTS overall", pts_ielts, "NA", "Rule not specified in policy")
    elif overall is None:
        add(f"IELTS overall >= {min_ielts}", pts_ielts, "FAIL", "Overall English score not extracted")
    elif overall >= min_ielts:
        add(f"IELTS overall >= {min_ielts}", pts_ielts, "PASS", f"overall={overall}")
    else:
        add(f"IELTS overall >= {min_ielts}", pts_ielts, "FAIL", f"overall={overall}")

    # Bank statement months
    min_months = _to_int(rules.get("min_bank_statement_months"))
    months = _to_int(bank.get("statement_months"))
    if min_months is None:
        add("Minimum bank statement months", pts_bank_months, "NA", "Rule not specified in policy")
    elif months is None:
        add(f"Bank statements >= {min_months} months", pts_bank_months, "FAIL", "Statement months not extracted")
    elif months >= min_months:
        add(f"Bank statements >= {min_months} months", pts_bank_months, "PASS", f"months={months}")
    else:
        add(f"Bank statements >= {min_months} months", pts_bank_months, "FAIL", f"months={months}")

    # Minimum average bank balance (if policy provides)
    min_avg = _to_float(rules.get("min_average_bank_balance"))
    avg_bal = _to_float(bank.get("avg_balance"))
    if min_avg is None:
        add("Minimum average bank balance", pts_bank_balance, "NA", "Rule not specified in policy")
    elif avg_bal is None:
        add(f"Avg balance >= {min_avg}", pts_bank_balance, "FAIL", "avg_balance not extracted")
    elif avg_bal >= min_avg:
        add(f"Avg balance >= {min_avg}", pts_bank_balance, "PASS", f"avg_balance={avg_bal}")
    else:
        add(f"Avg balance >= {min_avg}", pts_bank_balance, "FAIL", f"avg_balance={avg_bal}")

    # GPA
    min_gpa = _to_float(rules.get("min_gpa"))
    gpa = _to_float(transcript.get("gpa"))
    if min_gpa is None:
        add("Minimum GPA", pts_gpa, "NA", "Rule not specified in policy")
    elif gpa is None:
        add(f"GPA >= {min_gpa}", pts_gpa, "FAIL", "GPA not extracted")
    elif gpa >= min_gpa:
        add(f"GPA >= {min_gpa}", pts_gpa, "PASS", f"gpa={gpa}")
    else:
        add(f"GPA >= {min_gpa}", pts_gpa, "FAIL", f"gpa={gpa}")

    # Name match check from consistency_checks (policy expects identity consistency)
    name_status = next((c.get("status") for c in consistency_checks if c.get("check") == "Name Match"), None)
    if name_status == "PASS":
        add("Names consistent across docs", pts_name_match, "PASS", "Name Match = PASS")
    elif name_status == "FAIL":
        add("Names consistent across docs", pts_name_match, "FAIL", "Name Match = FAIL")
    else:
        add("Names consistent across docs", pts_name_match, "WARN", "Name Match not confident")

    # clamp
    score = max(0.0, min(100.0, score))

    # status from failed rules count
    if not breakdown:
        status = "NA"
    elif len(failed) == 0:
        status = "PASS"
    elif len(failed) <= 2:
        status = "WARN"
    else:
        status = "FAIL"

    return {
        "status": status,
        "score": score,
        "failed_rules": failed,
        "breakdown": breakdown,
    }