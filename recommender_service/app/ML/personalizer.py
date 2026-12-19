"""Tunes ranking weights to the traveller.

Two signals, both optional:
  * context: the preference model guesses what a trip like this one usually needs
    (short notice -> fastest, many passengers booked far ahead -> cheapest ...)
  * history: this user's own past sort choices (needs 3+ searches in the last 90 days)
Used only for the default "best" ranking, and always blended 50/50 with the neutral weights.
"""
import pandas as pd

from app.core.db import fetch_all
from app.ML.model_registry import registry
from app.services.ranking_services import BASE_WEIGHTS
from m_learn.features.features_engineering import ranker_features

MIN_HISTORY = 3
BLEND = 0.5


class Personalizer:
    @property
    def bundle(self):
        return registry.get("ranker")

    def context_profile(self, ctx: dict) -> dict | None:
        if not self.bundle:
            return None
        proba = self.bundle["model"].predict_proba(ranker_features(pd.DataFrame([ctx])))[0]
        return dict(zip(self.bundle["model"].classes_, map(float, proba)))

    @staticmethod
    def history_profile(db, user_id: int | None) -> dict | None:
        if not user_id:
            return None
        rows = fetch_all(db, """SELECT sort_priority, count(*)::int AS n FROM user_searches
                                 WHERE user_id = :u AND sort_priority IS NOT NULL
                                   AND created_at > now() - interval '90 days' GROUP BY 1""", {"u": user_id})
        total = sum(r["n"] for r in rows)
        return {r["sort_priority"]: r["n"] / total for r in rows} if total >= MIN_HISTORY else None

    def weights(self, db, user_id: int | None, ctx: dict) -> tuple[dict | None, dict | None]:
        context, history = self.context_profile(ctx), self.history_profile(db, user_id)
        if not context and not history:
            return None, None
        if context and history:
            profile = {k: 0.5 * context.get(k, 0) + 0.5 * history.get(k, 0) for k in BASE_WEIGHTS}
            source = "history+context"
        else:
            profile, source = (context or history), ("context" if context else "history")

        blended = {}
        for key in BASE_WEIGHTS["best"]:
            tuned = sum(profile.get(mode, 0.0) * BASE_WEIGHTS[mode][key] for mode in BASE_WEIGHTS)
            blended[key] = (1 - BLEND) * BASE_WEIGHTS["best"][key] + BLEND * tuned
        total = sum(blended.values())
        blended = {k: v / total for k, v in blended.items()}
        return blended, {"applied": True, "source": source,
                         "profile": {k: round(v, 2) for k, v in profile.items()},
                         "weights": {k: round(v, 2) for k, v in blended.items()}}


personalizer = Personalizer()