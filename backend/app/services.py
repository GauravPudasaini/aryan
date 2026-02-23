import json
import os
import re
from datetime import datetime
from typing import Any, Iterator

from dotenv import load_dotenv
from openai import AzureOpenAI

from .rules_engine import evaluate_rules
from .prompts import (
    BANK_EXTRACT_SYSTEM_PROMPT,
    CITIZENSHIP_EXTRACT_SYSTEM_PROMPT,
    COE_EXTRACT_SYSTEM_PROMPT,
    IELTS_EXTRACT_SYSTEM_PROMPT,
    PASSPORT_EXTRACT_SYSTEM_PROMPT,
    SOP_ENHANCE_SYSTEM_PROMPT,
    SOP_SYSTEM_PROMPT,
    TRANSCRIPT_EXTRACT_SYSTEM_PROMPT,
    VISA_CHAT_STREAM_SYSTEM_PROMPT,
    VISA_CHAT_SYSTEM_PROMPT,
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

    # ---------------- Core chat helpers ----------------

    def _chat_json(
        self,
        system_prompt: str,
        user_prompt: str,
        images: list[str] | None = None,
    ) -> dict[str, Any]:
        if images:
            user_content: Any = [{"type": "text", "text": user_prompt}]
            for img in images:
                user_content.append({"type": "image_url", "image_url": {"url": img}})
        else:
            user_content = user_prompt

        response = self.client.chat.completions.create(
            model=self.deployment,
            temperature=0.2,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
        )
        content = response.choices[0].message.content
        if not content:
            raise ValueError("Empty response from model")
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            raise ValueError("Model returned invalid JSON")

    def _chat_stream_text(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        stream = self.client.chat.completions.create(
            model=self.deployment,
            temperature=0.2,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            stream=True,
        )
        for event in stream:
            try:
                delta = event.choices[0].delta
                content = getattr(delta, "content", None)
            except Exception:
                content = None
            if content:
                yield str(content)

    # ---------------- Small utilities ----------------

    @staticmethod
    def _norm(s: Any) -> str:
        if s is None:
            return ""
        return re.sub(r"\s+", " ", str(s)).strip().lower()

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
    def _first_year(text: Any) -> int | None:
        if not text:
            return None
        m = re.search(r"(19\d{2}|20\d{2})", str(text))
        return int(m.group(1)) if m else None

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
        Deterministic spike detector:
        True  = spike likely
        False = spike unlikely
        None  = not enough data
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

        if len(amounts) < 4:
            return None

        amounts.sort()
        n = len(amounts)
        median = amounts[n // 2] if n % 2 == 1 else (amounts[n // 2 - 1] + amounts[n // 2]) / 2
        max_amt = amounts[-1]
        if median <= 0:
            return None

        if max_amt >= (3 * median) and max_amt >= (median + 500000):
            return True
        if max_amt <= (2 * median):
            return False
        return None

    # ---------------- Chatbot ----------------

    def answer_visa_question(self, message: str) -> str:
        msg = (message or "").strip()
        if not msg:
            raise ValueError("Message cannot be empty")
        data = self._chat_json(VISA_CHAT_SYSTEM_PROMPT, msg)
        answer = data.get("answer")
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError("Model did not return an answer")
        return answer.strip()

    def stream_visa_answer(self, message: str) -> Iterator[str]:
        msg = (message or "").strip()
        if not msg:
            raise ValueError("Message cannot be empty")
        return self._chat_stream_text(VISA_CHAT_STREAM_SYSTEM_PROMPT, msg)

    # ---------------- Extractors ----------------

    def extract_english_facts(self, english_text: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        facts = self._chat_json(
            IELTS_EXTRACT_SYSTEM_PROMPT,
            f"Extract English test facts from this {src}:\n\n{english_text}".strip(),
            images=images,
        )

        # normalize key variants so rules engine is stable
        if isinstance(facts, dict) and facts.get("overall") is None:
            facts["overall"] = (
                facts.get("overall_score")
                or facts.get("overall_band")
                or facts.get("average_band")
                or facts.get("total")
                or facts.get("total_score")
            )
        if isinstance(facts, dict) and not facts.get("test_type") and facts.get("test_name"):
            facts["test_type"] = facts.get("test_name")

        return facts if isinstance(facts, dict) else {}

    def extract_transcript_facts(self, transcript: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        data = self._chat_json(
            TRANSCRIPT_EXTRACT_SYSTEM_PROMPT,
            f"Extract transcript facts from this {src}:\n\n{transcript}".strip(),
            images=images,
        )
        return data if isinstance(data, dict) else {}

    def extract_bank_facts(self, bank_statement: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        data = self._chat_json(
            BANK_EXTRACT_SYSTEM_PROMPT,
            f"Extract bank statement facts from this {src}:\n\n{bank_statement}".strip(),
            images=images,
        )
        return data if isinstance(data, dict) else {}

    def extract_coe_facts(self, coe: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        data = self._chat_json(
            COE_EXTRACT_SYSTEM_PROMPT,
            f"Extract CoE facts from this {src}:\n\n{coe}".strip(),
            images=images,
        )
        return data if isinstance(data, dict) else {}

    def extract_passport_facts(self, passport_text: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        data = self._chat_json(
            PASSPORT_EXTRACT_SYSTEM_PROMPT,
            f"Extract passport facts from this {src}:\n\n{passport_text}".strip(),
            images=images,
        )
        return data if isinstance(data, dict) else {}

    def extract_citizenship_facts(self, citizenship_text: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        data = self._chat_json(
            CITIZENSHIP_EXTRACT_SYSTEM_PROMPT,
            f"Extract citizenship/identity document facts from this {src}:\n\n{citizenship_text}".strip(),
            images=images,
        )
        return data if isinstance(data, dict) else {}

    # ---------------- Consistency checks ----------------

    def _build_consistency_checks(self, facts: dict[str, Any], profile: dict[str, Any]) -> list[dict[str, Any]]:
        transcript = facts.get("transcript") or {}
        bank = facts.get("bank_statement") or {}
        coe = facts.get("coe") or {}
        english = facts.get("english_proficiency") or {}
        passport = facts.get("passport") or {}
        citizenship = facts.get("citizenship") or {}

        # Name consistency
        names = {
            "profile": profile.get("full_name"),
            "transcript": transcript.get("full_name"),
            "bank": bank.get("account_holder_name"),
            "coe": coe.get("student_name"),
            "passport": passport.get("full_name"),
            "citizenship": citizenship.get("full_name"),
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

        # Study gap (transcript end_year vs CoE start year)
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
        overall = self._to_float(
            english.get("overall")
            or english.get("overall_score")
            or english.get("overall_band")
            or english.get("average_band")
            or english.get("total")
            or english.get("total_score")
        )
        if overall is None:
            eng_check = {"check": "English Score Extracted", "status": "WARN", "details": "Could not extract an overall English test score."}
        else:
            eng_check = {"check": "English Score Extracted", "status": "PASS", "details": f"Overall English score detected: {overall}."}

        # Passport validity check
        from .rules_engine import _parse_date as _re_parse_date
        from datetime import datetime as _dt
        passport_expiry_raw = passport.get("expiry_date")
        passport_expiry_dt = _re_parse_date(passport_expiry_raw)
        if not passport:
            passport_check = {"check": "Passport", "status": "WARN", "details": "No passport document provided."}
        elif passport_expiry_dt is None:
            passport_check = {"check": "Passport", "status": "WARN", "details": "Passport present but expiry date could not be extracted."}
        else:
            days_left = (passport_expiry_dt - _dt.utcnow()).days
            if days_left >= 180:
                passport_check = {"check": "Passport", "status": "PASS", "details": f"Valid — expires {passport_expiry_raw} ({days_left} days left)."}
            elif days_left >= 0:
                passport_check = {"check": "Passport", "status": "WARN", "details": f"Expires soon: {passport_expiry_raw} ({days_left} days left). Consider renewal."}
            else:
                passport_check = {"check": "Passport", "status": "FAIL", "details": f"Passport expired on {passport_expiry_raw}. Must renew before applying."}
        
        # Citizenship / identity doc check
        if not citizenship:
            citizenship_check = {"check": "Identity Document", "status": "WARN", "details": "No citizenship or national identity document provided."}
        else:
            doc_type = citizenship.get("document_type", "Identity document")
            citizenship_check = {"check": "Identity Document", "status": "PASS", "details": f"{doc_type} present and extracted successfully."}

        return [name_check, gap_check, bank_months_check, spike_check, eng_check, passport_check, citizenship_check]
    
    def _consistency_score(self, checks: list[dict[str, Any]]) -> float:
        if not checks:
            return 0.0
        mapping = {"PASS": 100.0, "WARN": 60.0, "FAIL": 20.0}
        vals = [mapping.get(c.get("status", "WARN"), 60.0) for c in checks]
        return float(sum(vals) / len(vals))

    # ---------------- Main Visa Analysis ----------------
    

    def analyze_visa_documents(
        self,
        transcript: str,
        bank_statement: str,
        english_proficiency_test: str,
        coe: str,
        passport: str = "",
        citizenship: str = "",
        document_images: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        """document_images keys: 'transcript', 'bank_statement', 'english_proficiency_test',
        'coe', 'passport', 'citizenship'  — values are data URLs."""
        document_images = document_images or {}

        # 1) LLM assessment (narrative + factor scores)
        govt_section = ""
        if passport or "passport" in document_images:
            govt_section += f"\n\n[PASSPORT]\n{passport or '(see attached image)'}"
        if citizenship or "citizenship" in document_images:
            govt_section += f"\n\n[IDENTITY_CITIZENSHIP_DOC]\n{citizenship or '(see attached image)'}"

        user_prompt = f"""
Analyze these visa-related documents and return the required JSON.

[TRANSCRIPT]
{transcript or '(see attached image)'}

[BANK_STATEMENT]
{bank_statement or '(see attached image)'}

[ENGLISH_PROFICIENCY_TEST]
{english_proficiency_test or '(see attached image)'}

[COE]
{coe or '(see attached image)'}{govt_section}
""".strip()

        # Collect all provided images for the big prompt call
        all_images = [v for v in document_images.values() if v] or None
        analysis = self._chat_json(VISA_SYSTEM_PROMPT, user_prompt, images=all_images)
        # Ensure required keys exist (and correct types) so API responses never fail schema validation.
        analysis.setdefault("summary", "")
        analysis.setdefault("overall_score", 0)
        analysis.setdefault("overall_risk", "Medium")
        analysis.setdefault("extracted_profile", {})
        analysis.setdefault("factors", [])
        analysis.setdefault("next_actions", [])
        analysis.setdefault("strengths", [])
        analysis.setdefault("weaknesses", [])
        analysis.setdefault("recommendations", [])

        def _ensure_list(v: Any) -> list[Any]:
            return v if isinstance(v, list) else []

        def _ensure_dict(v: Any) -> dict[str, Any]:
            return v if isinstance(v, dict) else {}

        analysis["extracted_profile"] = _ensure_dict(analysis.get("extracted_profile"))
        analysis["factors"] = _ensure_list(analysis.get("factors"))
        analysis["next_actions"] = _ensure_list(analysis.get("next_actions"))
        analysis["strengths"] = _ensure_list(analysis.get("strengths"))
        analysis["weaknesses"] = _ensure_list(analysis.get("weaknesses"))
        analysis["recommendations"] = _ensure_list(analysis.get("recommendations"))

        # If the model returned a non-string summary, normalize it.
        if not isinstance(analysis.get("summary"), str):
            analysis["summary"] = str(analysis.get("summary") or "")

        # If the model returned a bad risk label, normalize it.
        if analysis.get("overall_risk") not in ("Low", "Medium", "High"):
            analysis["overall_risk"] = "Medium"

        llm_score = float(self._to_float(analysis.get("overall_score")) or 0.0)

        # 2) Extract structured facts (used for rules + consistency)
        try:
            english_facts = self.extract_english_facts(
                english_proficiency_test, image_b64=document_images.get("english_proficiency_test")
            )
        except Exception:
            english_facts = {}

        try:
            transcript_facts = self.extract_transcript_facts(
                transcript, image_b64=document_images.get("transcript")
            )
        except Exception:
            transcript_facts = {}

        try:
            bank_facts = self.extract_bank_facts(
                bank_statement, image_b64=document_images.get("bank_statement")
            )
        except Exception:
            bank_facts = {}

        # deterministic spike detection (text only)
        try:
            computed_spike = self._detect_deposit_spike(bank_statement)
        except Exception:
            computed_spike = None
        if computed_spike is not None:
            bank_facts["deposit_spike"] = computed_spike

        try:
            coe_facts = self.extract_coe_facts(coe, image_b64=document_images.get("coe"))
        except Exception:
            coe_facts = {}

        passport_facts: dict[str, Any] = {}
        if passport or "passport" in document_images:
            try:
                passport_facts = self.extract_passport_facts(
                    passport, image_b64=document_images.get("passport")
                )
            except Exception:
                passport_facts = {}

        citizenship_facts: dict[str, Any] = {}
        if citizenship or "citizenship" in document_images:
            try:
                citizenship_facts = self.extract_citizenship_facts(
                    citizenship, image_b64=document_images.get("citizenship")
                )
            except Exception:
                citizenship_facts = {}

        facts = {
            "english_proficiency": english_facts,
            "transcript": transcript_facts,
            "bank_statement": bank_facts,
            "coe": coe_facts,
            "passport": passport_facts,
            "citizenship": citizenship_facts,
        }

        # 3) Consistency checks + score
        profile = analysis.get("extracted_profile") or {}
        checks = self._build_consistency_checks(facts, profile)
        consistency_score = self._consistency_score(checks)

        # 4) Hardcoded rules evaluation
        rules_result = evaluate_rules(facts, checks)
        rules_score = float(rules_result.get("score") or 0.0)

        # 5) Final score = rules + LLM + consistency
        weights = {"rules": 0.45, "llm": 0.25, "consistency": 0.30}
        final_score = (weights["rules"] * rules_score) + (weights["llm"] * llm_score) + (weights["consistency"] * consistency_score)
        final_score = max(0.0, min(100.0, final_score))

        # risk label
        if final_score >= 75:
            overall_risk = "Low"
        elif final_score >= 55:
            overall_risk = "Medium"
        else:
            overall_risk = "High"

        # Override with final computed score
        analysis["overall_score"] = final_score
        analysis["overall_risk"] = overall_risk

        analysis["consistency_checks"] = checks
        analysis["rules_result"] = rules_result
        analysis["scoring"] = {
            "llm_score": llm_score,
            "rules_score": rules_score,
            "consistency_score": consistency_score,
            "final_score": final_score,
            "weights": weights,
        }

        return analysis

    # ---------------- SOP ----------------

    def analyze_sop(self, sop_text: str, image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        src = "image" if image_b64 else "text"
        user_prompt = f"""
Analyze this Statement of Purpose and return the required JSON.

[SOP]
{sop_text or '(see attached image)'}
""".strip()
        return self._chat_json(SOP_SYSTEM_PROMPT, user_prompt, images=images)

    def enhance_sop(self, sop_text: str, focus: str = "all", image_b64: str | None = None) -> dict[str, Any]:
        images = [image_b64] if image_b64 else None
        user_prompt = f"""
Focus area: {focus}

[SOP]
{sop_text or '(see attached image)'}
""".strip()
        result = self._chat_json(SOP_ENHANCE_SYSTEM_PROMPT, user_prompt, images=images)
        for i, s in enumerate(result.get("suggestions", [])):
            if not s.get("id"):
                s["id"] = f"s{i + 1}"
        return result