"""Fake search behaviour so the personalisation model has something to learn from.
Four kinds of traveller choose differently: budget, business, family and flexible."""
from datetime import timedelta

import numpy as np
import pandas as pd

from .config import SYNTHETIC_USER_BASE

# sort preferences, days booked ahead, passengers
PERSONAS = {
    "budget":   {"sort": {"cheapest": 0.70, "best": 0.20, "fewest_stops": 0.10}, "ahead": (14, 55), "pax": [1, 2]},
    "business": {"sort": {"fastest": 0.60, "fewest_stops": 0.25, "best": 0.15},  "ahead": (1, 6),   "pax": [1]},
    "family":   {"sort": {"cheapest": 0.45, "best": 0.40, "fewest_stops": 0.15}, "ahead": (10, 40), "pax": [3, 4, 5]},
    "flexible": {"sort": {"best": 0.55, "cheapest": 0.25, "fastest": 0.20},      "ahead": (3, 30),  "pax": [1, 2, 3]},
}


def build_user_searches(routes, airports, now, rng, users=500, per_user=30) -> pd.DataFrame:
    persona_names = list(PERSONAS)
    rows = []
    for u in range(users):
        user_id = SYNTHETIC_USER_BASE + u
        persona = PERSONAS[persona_names[u % len(persona_names)]]
        favourite = routes.sample(3, random_state=int(rng.integers(0, 10_000)))
        sorts, probs = list(persona["sort"]), list(persona["sort"].values())
        for _ in range(per_user):
            route = favourite.iloc[int(rng.integers(0, 3))] if rng.random() < 0.7 else routes.iloc[int(rng.integers(0, len(routes)))]
            created = now - timedelta(days=float(rng.uniform(0, 90)))
            ahead = int(rng.integers(persona["ahead"][0], persona["ahead"][1] + 1))
            rows.append({
                "user_id": user_id, "origin_code": route["origin_code"], "destination_code": route["dest_code"],
                "travel_date": (created + timedelta(days=ahead)).date(),
                "passengers": int(rng.choice(persona["pax"])),
                "sort_priority": str(rng.choice(sorts, p=probs)), "created_at": created,
            })
    df = pd.DataFrame(rows)
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    return df