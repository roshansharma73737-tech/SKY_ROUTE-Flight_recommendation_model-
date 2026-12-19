"""Chance that a flight leaves 15+ minutes late."""
import numpy as np
import pandas as pd

from app.ML.model_registry import registry
from m_learn.features.features_engineering import delay_features


class DelayPredictor:
    @property
    def bundle(self):
        return registry.get("delay")

    @property
    def available(self) -> bool:
        return self.bundle is not None

    @property
    def model_name(self) -> str:
        return "gradient_boosting" if self.available else "airline_average"

    def predict(self, rows: list[dict]) -> np.ndarray:
        """rows need: departure_time, distance_km, airline_id, origin_id, destination_id, delay_factor."""
        if not rows:
            return np.array([])
        if not self.available:
            # Fallback: the average late rate, nudged by how delay-prone the airline is
            return np.clip(0.2 * np.array([float(r.get("delay_factor", 1.0)) for r in rows]), 0.02, 0.9)
        df = pd.DataFrame(rows)
        return self.bundle["model"].predict_proba(delay_features(df))[:, 1]

    @staticmethod
    def level(probability: float) -> str:
        return "LOW" if probability < 0.20 else "MEDIUM" if probability < 0.30 else "HIGH"


delay_predictor = DelayPredictor()