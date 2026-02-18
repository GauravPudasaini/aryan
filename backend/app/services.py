import json
import os
from typing import Any

from dotenv import load_dotenv
from openai import AzureOpenAI

from .prompts import SOP_SYSTEM_PROMPT, VISA_SYSTEM_PROMPT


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
        except json.JSONDecodeError as exc:
            raise ValueError("Model returned invalid JSON") from exc

    def analyze_visa_documents(
        self,
        transcript: str,
        bank_statement: str,
        english_proficiency_test: str,
        coe: str,
    ) -> dict[str, Any]:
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
        return self._chat_json(VISA_SYSTEM_PROMPT, user_prompt)

    def analyze_sop(self, sop_text: str) -> dict[str, Any]:
        user_prompt = f"""
Analyze this Statement of Purpose and return the required JSON.

[SOP]
{sop_text}
""".strip()
        return self._chat_json(SOP_SYSTEM_PROMPT, user_prompt)
