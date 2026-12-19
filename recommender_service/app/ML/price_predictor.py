"""Fare forecasting: "buy now or wait?"

The model predicts a fare multiplier (fare / base fare) from days left, time of day, weekday,
festivals, distance and airline. For one flight, the expected fare in N days is
today's fare x multiplier(days left - N) / multiplier(days left now).
"""
import numpy as np
import pandas as pd

from app.ML.model_registry import registry
from m_learn.features.features_engineering import price_features

HORIZONS = (1, 3, 7)
MOVE = 0.04  # a 4% expected move is treated as a real rise or drop


class PricePredictor:
    @property
    def bundle(self):
        return registry.get("price")

    @property
    def available(self) -> bool:
        return self.bundle is not None

    @property
    def error_pct(self) -> float | None:
        return round(self.bundle["metrics"]["mape"] * 100, 1) if self.available else None

    def _multipliers(self, flight: dict, days: list[float]) -> np.ndarray:
        df = pd.DataFrame({
            "days_to_departure": days, "departure_time": [flight["departure_time"]] * len(days),
            "distance_km": flight["distance_km"], "airline_id": flight["airline_id"],
            "origin_id": flight["origin_id"], "destination_id": flight["destination_id"],
        })
        return np.clip(self.bundle["model"].predict(price_features(df)), 0.3, None)

    def expected_prices(self, flight: dict, days_now: float, days_ahead: list[float]) -> list[float]:
        """Expected fare when `days_ahead` days have passed (each must be <= days_now)."""
        days = [max(days_now - h, 0.0) for h in days_ahead]
        mult = self._multipliers(flight, [days_now] + days)
        return [round(float(flight["current_price"] * m / mult[0])) for m in mult[1:]]

    def advice(self, flight: dict, days_now: float) -> dict:
        current = float(flight["current_price"])
        if days_now < 1:
            return {"recommendation": "BUY_NOW", "confidence": 0.9, "forecast": {}, "expected_change_pct": None,
                    "reasons": ["The flight leaves in under a day, so fares will not get better."],
                    "model": "rule_based", "model_error_pct": None}

        horizons = [h for h in HORIZONS if h < days_now] or [max(days_now - 0.01, 0.1)]
        if not self.available:
            return self._rule_based(current, days_now)

        prices = self.expected_prices(flight, days_now, horizons)
        changes = [p / current - 1 for p in prices]
        forecast = {f"{h}d": float(p) for h, p in zip(horizons, prices)}
        mape = max(self.bundle["metrics"]["mape"], 0.01)
        headline = changes[-1]
        reasons = []

        if max(changes) >= MOVE:
            rec = "BUY_NOW"
            top = int(np.argmax(changes))
            reasons.append(f"Fares for this flight are expected to rise about {changes[top] * 100:.0f}% within {horizons[top]:g} days.")
            if days_now <= 14:
                reasons.append("Fares climb quickly in the last two weeks before departure.")
            confidence = 0.5 + 0.1 * (changes[top] / mape)
        elif min(changes) <= -MOVE:
            rec = "WAIT"
            low = int(np.argmin(changes))
            reasons.append(f"Fares are expected to ease about {abs(changes[low]) * 100:.0f}% within {horizons[low]:g} days.")
            reasons.append("Booking very far ahead is usually pricier than booking 4 to 6 weeks out.")
            confidence = 0.5 + 0.1 * (abs(changes[low]) / mape)
            headline = changes[low]
        else:
            rec = "NEUTRAL"
            reasons.append("The model expects the fare to stay within a few percent for the next week.")
            confidence = 0.5 + 0.1 * ((MOVE - max(abs(c) for c in changes)) / mape)
        return {"recommendation": rec, "confidence": round(min(0.95, max(0.5, confidence)), 2), "forecast": forecast,
                "expected_change_pct": round(headline * 100, 1), "reasons": reasons,
                "model": "gradient_boosting", "model_error_pct": self.error_pct}

    @staticmethod
    def _rule_based(current: float, days_now: float) -> dict:
        if days_now <= 14:
            rec, why = "BUY_NOW", "Fares usually climb in the last two weeks before departure."
        elif days_now >= 50:
            rec, why = "WAIT", "Booking more than 7 weeks ahead is usually pricier than booking later."
        else:
            rec, why = "NEUTRAL", "This is the usual sweet spot for booking; fares are fairly flat."
        return {"recommendation": rec, "confidence": 0.5, "forecast": {}, "expected_change_pct": None,
                "reasons": [why, "No trained fare model is loaded, so this is a general rule."],
                "model": "rule_based", "model_error_pct": None}

    def forecast_curve(self, flight: dict, days_now: float, steps: int = 14) -> list[tuple[float, float]]:
        """(days to departure, expected fare) for each coming day."""
        if not self.available or days_now <= 0:
            return []
        ahead = [float(k) for k in range(0, min(steps, int(days_now)) + 1)]
        prices = self.expected_prices(flight, days_now, ahead)
        return [(round(days_now - k, 1), p) for k, p in zip(ahead, prices)]


price_predictor = PricePredictor()