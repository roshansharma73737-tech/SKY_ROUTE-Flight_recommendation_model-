"""Seat maps for upcoming flights (20 rows x 6 seats) and how full each flight already is."""
import numpy as np
import pandas as pd

from .config import SEATS_PER_FLIGHT

LETTERS = np.array(list("ABCDEF"))
TYPES = {"A": "window", "B": "middle", "C": "aisle", "D": "aisle", "E": "middle", "F": "window"}


def _layout() -> pd.DataFrame:
    rows = np.repeat(np.arange(1, SEATS_PER_FLIGHT // 6 + 1), 6)
    letters = np.tile(LETTERS, SEATS_PER_FLIGHT // 6)
    extra = np.where(rows <= 3, 400, np.where(np.isin(rows, [12, 13]), 250, 0))
    extra = extra + np.where(np.isin(letters, ["A", "F"]) & (rows > 3), 100, 0)
    return pd.DataFrame({
        "seat_no": [f"{r}{l}" for r, l in zip(rows, letters)],
        "seat_type": [TYPES[l] for l in letters],
        "extra_price": extra.astype(float),
    })


def build_seats(upcoming: pd.DataFrame, now, rng):
    """Returns (seats rows, sold seat count per upcoming flight)."""
    layout = _layout()
    n, per = len(upcoming), len(layout)
    days_left = (upcoming["departure_time"] - pd.Timestamp(now)).dt.total_seconds().to_numpy() / 86400
    load = np.clip(0.30 + 0.55 * np.exp(-days_left / 25) + rng.normal(0, 0.10, n), 0.05, 0.97)
    sold = np.round(load * per).astype(int)

    rank = rng.random((n, per)).argsort(axis=1).argsort(axis=1)   # random order of seats per flight
    taken = rank < sold[:, None]

    seats = pd.DataFrame({
        "flight_id": np.repeat(upcoming["id"].to_numpy(), per),
        "seat_no": np.tile(layout["seat_no"].to_numpy(), n),
        "seat_type": np.tile(layout["seat_type"].to_numpy(), n),
        "extra_price": np.tile(layout["extra_price"].to_numpy(), n),
        "is_available": ~taken.ravel(),
    })
    return seats, sold