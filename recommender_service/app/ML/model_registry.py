"""Loads the trained models once at startup. If a model file is missing the API still works:
each predictor falls back to a simple rule and says so in its response."""
import logging
from pathlib import Path

import joblib

from app.core.config import settings

log = logging.getLogger("skyroute.models")
MODEL_NAMES = ("price", "delay", "ranker")


class ModelRegistry:
    def __init__(self, model_dir: Path):
        self.model_dir = model_dir
        self._bundles: dict[str, dict] = {}

    def load_all(self) -> None:
        """Only files in our own model folder are loaded (joblib files must come from a trusted place)."""
        self._bundles = {}
        for name in MODEL_NAMES:
            path = self.model_dir / f"{name}_model.joblib"
            if not path.exists():
                log.warning("No %s model at %s, using the rule-based fallback", name, path)
                continue
            try:
                self._bundles[name] = joblib.load(path)
                log.info("Loaded %s model (trained %s)", name, self._bundles[name].get("trained_at"))
            except Exception as exc:  # a corrupt or incompatible file must not stop the API
                log.error("Could not load %s model: %s. Retrain it with the same package versions.", name, exc)

    def get(self, name: str) -> dict | None:
        return self._bundles.get(name)

    def status(self) -> dict:
        return {name: ({"loaded": True, "trained_at": b.get("trained_at"), "rows": b.get("rows"), "metrics": b.get("metrics")}
                       if (b := self._bundles.get(name)) else {"loaded": False})
                for name in MODEL_NAMES}


registry = ModelRegistry(settings.model_dir)