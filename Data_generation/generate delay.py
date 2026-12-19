"""Delay history. Delays are more likely for some airlines, in the evening, in the
monsoon, and at busy airports. Departed flights get a final status; upcoming ones are ON_TIME."""
import numpy as np
import pandas as pd

from .config import TZ

REASONS = ["Air traffic congestion", "Late arriving aircraft", "Weather", "Technical check", "Crew availability"]
REASON_P = [0.30, 0.30, 0.20, 0.12, 0.08]


def build_delays(flights, airlines, airports, now, rng) -> pd.DataFrame:
    n = len(flights)
    local = flights["departure_time"].dt.tz_convert(TZ)
    hour, month, dow = local.dt.hour.to_numpy(), local.dt.month.to_numpy(), local.dt.day_of_week.to_numpy()

    delay_factor = flights["airline_id"].map(airlines.set_index("id")["delay_factor"]).to_numpy()
    code = flights["origin_id"].map(airports.set_index("id")["code"]).to_numpy()

    logit = -1.6 + 1.2 * np.log(delay_factor)
    logit += np.select([np.isin(code, ["DEL", "BOM"]), code == "BLR"], [0.35, 0.15], 0.0)
    logit += np.select([(hour >= 17) & (hour <= 22), hour <= 8], [0.55, -0.25], 0.0)
    wet = np.isin(month, [6, 7, 8, 9])
    logit += np.where(wet & np.isin(code, ["BOM", "GOI", "COK", "PNQ"]), 0.7, np.where(wet, 0.2, 0.0))
    logit += np.where(np.isin(dow, [4, 6]), 0.15, 0.0)

    delayed = rng.random(n) < 1 / (1 + np.exp(-logit))
    minutes = np.where(delayed, np.minimum(15 + rng.exponential(40, n), 360), rng.integers(0, 10, n)).round().astype(int)
    departed = (flights["departure_time"] <= pd.Timestamp(now)).to_numpy()
    cancelled = departed & (rng.random(n) < 0.01)

    status = np.where(~departed, "ON_TIME", np.where(cancelled, "CANCELLED", "ARRIVED"))
    minutes = np.where(~departed | cancelled, 0, minutes)
    reason = np.where(minutes >= 15, rng.choice(REASONS, size=n, p=REASON_P), None)
    return pd.DataFrame({
        "flight_id": flights["id"].to_numpy(), "status": status, "delay_minutes": minutes,
        "delay_reason": reason, "updated_at": pd.Timestamp(now).tz_convert("UTC"),
    })