"""Daily flight schedules for every route, for the past and the future."""
from datetime import datetime, time, timedelta, timezone

import numpy as np
import pandas as pd

from .config import DAYS_FUTURE, DAYS_PAST, SEATS_PER_FLIGHT, TZ

METRO_HOURS = [6, 7, 9, 11, 13, 15, 17, 19, 20, 22]
AIRLINE_WEIGHTS = {"6E": 0.40, "AI": 0.20, "QP": 0.12, "SG": 0.13, "IX": 0.15}


def _make_slots(route, airlines, rng, used_numbers):
    """A slot is one daily departure: (hour, minute, airline row, flight number, duration, base price)."""
    count = 4 if route["tier"] == "metro" else 2
    hours = sorted(rng.choice(METRO_HOURS, size=count, replace=False))
    codes = list(AIRLINE_WEIGHTS)
    probs = np.array([AIRLINE_WEIGHTS[c] for c in codes])
    slots = []
    for hour in hours:
        airline = airlines.set_index("code").loc[rng.choice(codes, p=probs / probs.sum())]
        code = airline.name
        while True:
            number = f"{code}{int(rng.integers(100, 999))}"
            if number not in used_numbers:
                used_numbers.add(number)
                break
        km = route["distance_km"]
        duration = int(round((40 + km / 760 * 60 + rng.normal(0, 4)) / 5) * 5)
        base = round((1500 + 3.1 * km) * float(airline.price_factor) * rng.uniform(0.95, 1.05), -1)
        slots.append((int(hour), int(rng.choice([0, 10, 20, 30, 40, 50])), int(airline.id), number, max(duration, 55), base))
    return slots


def build_flights(airlines, routes, now, rng, days_past=DAYS_PAST, days_future=DAYS_FUTURE) -> pd.DataFrame:
    """Flights without final prices. generate_price_history fills current_price."""
    today = now.astimezone(TZ).date()
    start = now - timedelta(days=days_past)
    end = now + timedelta(days=days_future)
    used_numbers = set()
    rows = []
    for _, route in routes.iterrows():
        for hour, minute, airline_id, number, duration, base in _make_slots(route, airlines, rng, used_numbers):
            for offset in range(-days_past - 1, days_future + 2):
                dep_local = datetime.combine(today + timedelta(days=offset), time(hour, minute), tzinfo=TZ)
                dep = dep_local.astimezone(timezone.utc)
                if not (start <= dep < end):
                    continue
                rows.append((number, airline_id, int(route["origin_id"]), int(route["dest_id"]),
                             dep, dep + timedelta(minutes=duration), duration, float(base)))

    df = pd.DataFrame(rows, columns=["flight_number", "airline_id", "origin_id", "destination_id",
                                     "departure_time", "arrival_time", "duration_minutes", "base_price"])
    df["departure_time"] = pd.to_datetime(df["departure_time"], utc=True)
    df["arrival_time"] = pd.to_datetime(df["arrival_time"], utc=True)
    df = df.sort_values(["departure_time", "origin_id", "destination_id"]).reset_index(drop=True)
    df.insert(0, "id", range(1, len(df) + 1))
    df["stops"] = 0
    df["cabin_class"] = "economy"
    df["current_price"] = df["base_price"]
    df["total_seats"] = SEATS_PER_FLIGHT
    df["available_seats"] = 0
    df["is_active"] = df["departure_time"] > pd.Timestamp(now)  # departed flights are history only
    return df