import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class PolicyLoadResult:
    rules: dict[str, Any] | None
    source: str
    warning: str | None = None


class PolicyStore:
    """
    Policy is maintained by developer in:
      backend/policies/current_policy.txt

    The system extracts structured rules and caches them in:
      backend/policies/current_policy.json

    If TXT changes (newer mtime), JSON is regenerated.
    """

    def __init__(self, base_dir: str) -> None:
        self.base_dir = Path(base_dir)
        self.txt_path = self.base_dir / "current_policy.txt"
        self.json_path = self.base_dir / "current_policy.json"

    def read_policy_text(self) -> str:
        if not self.txt_path.exists():
            raise FileNotFoundError(f"Policy text file not found: {self.txt_path}")
        return self.txt_path.read_text(encoding="utf-8", errors="ignore").strip()

    def _is_json_stale(self) -> bool:
        if not self.json_path.exists():
            return True
        try:
            return self.txt_path.stat().st_mtime > self.json_path.stat().st_mtime
        except Exception:
            return True

    def load_cached_rules(self) -> dict[str, Any] | None:
        if not self.json_path.exists():
            return None
        try:
            return json.loads(self.json_path.read_text(encoding="utf-8"))
        except Exception:
            return None

    def save_cached_rules(self, rules: dict[str, Any]) -> None:
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.json_path.write_text(json.dumps(rules, indent=2), encoding="utf-8")

    def get_rules(self, extractor_func) -> PolicyLoadResult:
        """
        extractor_func(policy_text) -> dict rules
        """
        if not self.txt_path.exists():
            return PolicyLoadResult(rules=None, source="none", warning="current_policy.txt not found")

        # Use cache if up to date
        if not self._is_json_stale():
            cached = self.load_cached_rules()
            if cached:
                return PolicyLoadResult(rules=cached, source="cache")

        # Regenerate rules from txt
        text = self.read_policy_text()
        if not text:
            return PolicyLoadResult(rules=None, source="txt", warning="Policy text is empty")

        rules = extractor_func(text)
        if isinstance(rules, dict) and rules:
            self.save_cached_rules(rules)
            return PolicyLoadResult(rules=rules, source="txt->json")

        return PolicyLoadResult(rules=None, source="txt", warning="Policy extraction returned empty rules")