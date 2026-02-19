import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import AzureOpenAI

from .policy_engine import evaluate_policy
from .policy_store import PolicyStore
from .prompts import (
    BANK_EXTRACT_SYSTEM_PROMPT,
    COE_EXTRACT_SYSTEM_PROMPT,
    IELTS_EXTRACT_SYSTEM_PROMPT,
    POLICY_EXTRACT_SYSTEM_PROMPT,
    SOP_SYSTEM_PROMPT,
    TRANSCRIPT_EXTRACT_SYSTEM_PROMPT,
    VISA_SYSTEM_PROMPT,
)

load_dotenv()


class LLMService:
    def __init__(self) -> None:
        endpoint = os.getenv("AZURE_OPENAI_ENDPOINT")
        api_key = os.getenv("AZURE_OPENAI_KEY")
        deployment = os.getenv("AZURE_DEPLOYMENT")

        if not endpoint or not api_key or not deployment:
            raise ValueError(
                "Missing Azure OpenAI config. Set AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_KEY, AZURE_DEPLOYMENT in .env"
            )

        self.deployment = deployment
        self.client = AzureOpenAI(
            api_key=api_key,
            api_version="2024-08-01-preview",
            azure_endpoint=endpoint,
        )

        # Policy lives in backend/policies/current_policy.txt
        # We set base_dir relative to this file: backend/app/services.py -> backend/policies
        backend_dir = Path(__file__).resolve().parents[1]
        self.policy_store = PolicyStore(str(backend_dir / "policies"))

    def _chat_json(self, system_prompt: str, user_prompt: str) -> dict[str, Any]:
        response = self.client.chat.completions.create(
            model=self.deployment,
            temperature=0.2,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )

        content = response.choices[0].message.content
        if not content:
            raise ValueError("Empty response from model")

        try:
            return json.loads(content)
        except json.JSONDecodeError:
            raise ValueError("Model returned invalid JSON")

    # ---------- Helpers (non-LLM logic) ----------

    @staticmethod
    def _norm(s: Any) -> str:
        if s is None:
            return ""
        return re.sub(r"\s+", " ", str(s)).strip().lower()

    @staticmethod
    def _first_year(text: Any) -> int | None:
        if not text:
            return None
        m = re.search(r"(19\d{2}|20\d{2})", str(text))
        return int(m.group(1)) if m else None

    @staticmethod
    def _to_float(x: Any) -> float | None:
        try:
            if x is None:
                return None
            return float(x)
        except Exception:
            return None

    @staticmethod
    def _to_int(x: Any) -> int | None:
        try:
            if x is None:
                return None
            return int(float(x))
        except Exception:
            return None

    @staticmethod
    def _safe_date_year(x: Any) -> int | None:
        if not x:
            return None
        for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
            try:
                return datetime.strptime(str(x).strip(), fmt).year
            except Exception:
                pass
        return LLMService._first_year(x)

    @staticmethod
    def _parse_money(s: str) -> float | None:
        if not s:
            return None
        try:
            cleaned = s.replace(",", "").strip()
            return float(cleaned)
        except Exception:
            return None

    def _detect_deposit_spike(self, bank_text: str) -> bool | None:
        """
        Deterministically detect a suspicious deposit spike from raw bank statement text.
        Returns:
          True  -> spike likely
          False -> spike unlikely
          None  -> not enough info
        """
        if not bank_text:
            return None

        text = bank_text.lower()
        keywords = ("deposit", "cash deposit", "credit", "cr", "transfer in", "received", "remit", "remittance")

        amounts: list[float] = []
        for line in text.splitlines():
            if not line.strip():
                continue
            if not any(k in line for k in keywords):
                continue

            matches = re.findall(r"\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d{4,}(?:\.\d+)?\b", line)
            for m in matches:
                val = self._parse_money(m)
                if val is None or val < 1000:
                    continue
                amounts.append(val)

        # Not enough deposit events to decide
        if len(amounts) < 4:
            return None

        amounts.sort()
        n = len(amounts)
        median = amounts[n // 2] if n % 2 == 1 else (amounts[n // 2 - 1] + amounts[n // 2]) / 2
        max_amt = amounts[-1]

        if median <= 0:
            return None

        # Spike = >= 3x median and at least +500k above median (NPR scale friendly)
        if max_amt >= (3 * median) and max_amt >= (median + 500000):
            return True

        # Strongly no spike if max <= 2x median
        if max_amt <= (2 * median):
            return False

        return None

    # ---------- Extractors ----------

    def extract_ielts_facts(self, english_proficiency_test: str) -> dict[str, Any]:
        return self._chat_json(
            IELTS_EXTRACT_SYSTEM_PROMPT,
            f"Extract English test facts from this text:\n\n{english_proficiency_test}".strip(),
        )

    def extract_transcript_facts(self, transcript: str) -> dict[str, Any]:
        return self._chat_json(
            TRANSCRIPT_EXTRACT_SYSTEM_PROMPT,
            f"Extract transcript facts from this text:\n\n{transcript}".strip(),
        )

    def extract_bank_facts(self, bank_statement: str) -> dict[str, Any]:
        return self._chat_json(
            BANK_EXTRACT_SYSTEM_PROMPT,
            f"Extract bank statement facts from this text:\n\n{bank_statement}".strip(),
        )

    def extract_coe_facts(self, coe: str) -> dict[str, Any]:
        return self._chat_json(
            COE_EXTRACT_SYSTEM_PROMPT,
            f"Extract CoE facts from this text:\n\n{coe}".strip(),
        )

    def extract_policy_rules(self, policy_text: str) -> dict[str, Any]:
        return self._chat_json(
            POLICY_EXTRACT_SYSTEM_PROMPT,
            f"Extract policy rules from this policy text:\n\n{policy_text}".strip(),
        )

    # ---------- Consistency checks ----------

    def _build_consistency_checks(self, facts: dict[str, Any], profile: dict[str, Any]) -> list[dict[str, Any]]:
        transcript = facts.get("transcript") or {}
        bank = facts.get("bank_statement") or {}
        coe = facts.get("coe") or {}
        english = facts.get("english_proficiency") or {}

        # Name consistency
        names = {
            "profile": profile.get("full_name"),
            "transcript": transcript.get("full_name"),
            "bank": bank.get("account_holder_name"),
            "coe": coe.get("student_name"),
        }
        norm_names = {k: self._norm(v) for k, v in names.items() if v}
        unique = sorted(set(norm_names.values()))
        if len(unique) <= 1 and len(norm_names) >= 2:
            name_check = {"check": "Name Match", "status": "PASS", "details": "Names appear consistent across documents."}
        elif len(norm_names) <= 1:
            name_check = {"check": "Name Match", "status": "WARN", "details": "Could not confidently extract applicant name from multiple documents."}
        else:
            detail = "; ".join([f"{k}: {names.get(k)}" for k in names.keys() if names.get(k)])
            name_check = {"check": "Name Match", "status": "FAIL", "details": f"Different names detected. {detail}"}

        # Study gap (end_year vs CoE start year)
        grad_year = self._to_int(transcript.get("end_year"))
        coe_start_year = self._safe_date_year(coe.get("start_date"))
        if grad_year and coe_start_year:
            gap = max(0, coe_start_year - grad_year)
            if gap <= 2:
                gap_check = {"check": "Study Gap", "status": "PASS", "details": f"Estimated gap is {gap} year(s)."}
            elif gap <= 4:
                gap_check = {"check": "Study Gap", "status": "WARN", "details": f"Estimated gap is {gap} year(s). Consider explaining this clearly."}
            else:
                gap_check = {"check": "Study Gap", "status": "FAIL", "details": f"Estimated gap is {gap} year(s). Strong justification is needed."}
        else:
            gap_check = {"check": "Study Gap", "status": "WARN", "details": "Could not compute study gap (missing transcript end_year or CoE start_date)."}

        # Bank statement coverage
        months = self._to_int(bank.get("statement_months"))
        if months is None:
            bank_months_check = {"check": "Bank Statement Coverage", "status": "WARN", "details": "Could not detect statement coverage months."}
        elif months >= 3:
            bank_months_check = {"check": "Bank Statement Coverage", "status": "PASS", "details": f"Statement coverage: {months} month(s)."}
        else:
            bank_months_check = {"check": "Bank Statement Coverage", "status": "FAIL", "details": f"Only {months} month(s) detected. More history is safer."}

        # Deposit spike
        spike = bank.get("deposit_spike")
        if spike is True:
            spike_check = {"check": "Deposit Pattern", "status": "WARN", "details": "A sudden large deposit/spike may be present. Provide source evidence if applicable."}
        elif spike is False:
            spike_check = {"check": "Deposit Pattern", "status": "PASS", "details": "No obvious deposit spike detected."}
        else:
            spike_check = {"check": "Deposit Pattern", "status": "WARN", "details": "Could not determine whether a deposit spike exists."}

        # English score extracted
        overall = self._to_float(english.get("overall"))
        if overall is None:
            eng_check = {"check": "English Score Extracted", "status": "WARN", "details": "Could not extract an overall English test score."}
        else:
            eng_check = {"check": "English Score Extracted", "status": "PASS", "details": f"Overall English score detected: {overall}."}

        return [name_check, gap_check, bank_months_check, spike_check, eng_check]

    def _consistency_score(self, checks: list[dict[str, Any]]) -> float:
        if not checks:
            return 0.0
        mapping = {"PASS": 100.0, "WARN": 60.0, "FAIL": 20.0}
        vals = [mapping.get(c.get("status", "WARN"), 60.0) for c in checks]
        return sum(vals) / len(vals)

    # ---------- Main Visa Analysis ----------

    def analyze_visa_documents(
        self,
        transcript: str,
        bank_statement: str,
        english_proficiency_test: str,
        coe: str,
    ) -> dict[str, Any]:
        # 1) LLM visa reasoning (soft assessment)
        user_prompt = f"""
Analyze these visa-related documents and return the required JSON.

[TRANSCRIPT]
{transcript}

[BANK_STATEMENT]
{bank_statement}

[ENGLISH_PROFICIENCY_TEST]
{english_proficiency_test}

[COE]
{coe}
""".strip()

        analysis = self._chat_json(VISA_SYSTEM_PROMPT, user_prompt)

        # Ensure new fields exist even if model forgets
        analysis.setdefault("strengths", [])
        analysis.setdefault("weaknesses", [])
        analysis.setdefault("recommendations", [])

        # LLM score (as float)
        llm_score = float(self._to_float(analysis.get("overall_score")) or 0.0)

        # 2) Extract facts (internal only)
        try:
            english_facts = self.extract_ielts_facts(english_proficiency_test)
        except Exception:
            english_facts = {}

        try:
            transcript_facts = self.extract_transcript_facts(transcript)
        except Exception:
            transcript_facts = {}

        try:
            bank_facts = self.extract_bank_facts(bank_statement)
        except Exception:
            bank_facts = {}

        # Deterministic spike detection (preferred)
        try:
            computed_spike = self._detect_deposit_spike(bank_statement)
        except Exception:
            computed_spike = None
        if computed_spike is not None:
            bank_facts["deposit_spike"] = computed_spike

        try:
            coe_facts = self.extract_coe_facts(coe)
        except Exception:
            coe_facts = {}

        facts = {
            "english_proficiency": english_facts,
            "transcript": transcript_facts,
            "bank_statement": bank_facts,
            "coe": coe_facts,
        }

        # 3) Consistency checks + score
        profile = analysis.get("extracted_profile") or {}
        checks = self._build_consistency_checks(facts, profile)
        consistency_score = float(self._consistency_score(checks))

        # 4) Load + extract policy rules automatically from file (developer-managed)
        pol = self.policy_store.get_rules(self.extract_policy_rules)
        rules = pol.rules or {}

        # 5) Evaluate policy compliance -> policy_score
        policy_eval = evaluate_policy(rules, facts, checks)
        policy_score = float(policy_eval.get("score") or 0.0)

        # 6) Final score (policy-driven)
        weights = {"policy": 0.45, "llm": 0.25, "consistency": 0.30}
        final_score = (weights["policy"] * policy_score) + (weights["llm"] * llm_score) + (weights["consistency"] * consistency_score)
        final_score = max(0.0, min(100.0, final_score))

        # 7) Final risk label based on final_score + policy status
        # If policy fails badly, force higher risk
        policy_status = policy_eval.get("status", "NA")
        if policy_status == "FAIL" and final_score < 70:
            overall_risk = "High"
        else:
            if final_score >= 75:
                overall_risk = "Low"
            elif final_score >= 55:
                overall_risk = "Medium"
            else:
                overall_risk = "High"

        # Override LLM output with FINAL policy-driven result
        analysis["overall_score"] = final_score
        analysis["overall_risk"] = overall_risk

        # Attach visible supportive outputs (NOT raw extracted facts)
        analysis["consistency_checks"] = checks
        analysis["policy_result"] = policy_eval
        analysis["scoring"] = {
            "llm_score": llm_score,
            "policy_score": policy_score,
            "consistency_score": consistency_score,
            "final_score": final_score,
            "weights": weights,
        }

        return analysis

    # ---------- SOP ----------

    def analyze_sop(self, sop_text: str) -> dict[str, Any]:
        user_prompt = f"""
Analyze this Statement of Purpose and return the required JSON.

[SOP]
{sop_text}
""".strip()
        return self._chat_json(SOP_SYSTEM_PROMPT, user_prompt)