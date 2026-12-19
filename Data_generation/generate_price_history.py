"""Fare history. Fares rise sharply in the last two weeks, are a little high very far out,
and are higher on Fridays/Sundays, in rush hours and around festivals."""
import numpy as np
import pandas as pd

from .config import CHECKPOINTS, FESTIVALS, TZ


def is_festival(dates) -> np.ndarray:
    """True when a date is within 3 days of a festival (dates: array of datetime64[D])."""
    dates = pd.DatetimeIndex(dates)
    flag = np.zeros(len(dates), dtype=bool)
    for month, day in FESTIVALS:
        for year in {dates.year.min() - 1, dates.year.min(), dates.year.max(), dates.year.max() + 1}:
            centre = pd.Timestamp(year=int(year), month=month, day=day)
            flag |= np.abs((dates - centre).days) <= 3
    return flag


def price_multiplier(days, dow, hour, festival, flight_effect, noise):
    time_curve = 1 + 1.1 * np.exp(-days / 9.0) + 0.14 / (1 + np.exp(-(days - 52) / 4.0))
    weekday = np.where(np.isin(dow, [4, 6]), 1.08, np.where(dow == 5, 0.97, 1.0))
    rush = np.where(((hour >= 6) & (hour <= 9)) | ((hour >= 17) & (hour <= 21)), 1.10, 1.0)
    return time_curve * weekday * rush * np.where(festival, 1.25, 1.0) * flight_effect * noise


def apply_prices(flights: pd.DataFrame, now, rng):
    """Returns (flights with current_price filled in, price_history rows)."""
    n = len(flights)
    dep_local = flights["departure_time"].dt.tz_convert(TZ)
    dow = dep_local.dt.day_of_week.to_numpy()
    hour = dep_local.dt.hour.to_numpy()
    festival = is_festival(dep_local.dt.tz_localize(None).dt.normalize())
    dep = flights["departure_time"].dt.tz_convert("UTC").dt.tz_localize(None).to_numpy().astype("datetime64[s]")
    base = flights["base_price"].to_numpy()
    effect = rng.lognormal(0, 0.05, n)
    now_np = np.datetime64(now.astimezone(pd.Timestamp(0, tz="UTC").tz).replace(tzinfo=None), "s")

    cp = np.array(CHECKPOINTS)
    recorded = dep[:, None] - (cp * 86400).astype("timedelta64[s]")[None, :]
    keep = recorded <= now_np
    days = np.broadcast_to(cp, (n, len(cp)))
    noise = rng.lognormal(0, 0.025, (n, len(cp)))
    price = np.round(base[:, None] * price_multiplier(
        days, dow[:, None], hour[:, None], festival[:, None], effect[:, None], noise))

    idx_f, idx_c = np.nonzero(keep)
    history = pd.DataFrame({
        "flight_id": flights["id"].to_numpy()[idx_f],
        "price": price[idx_f, idx_c],
        "days_to_departure": cp[idx_c],
        "recorded_at": pd.to_datetime(recorded[idx_f, idx_c]).tz_localize("UTC"),
    })

    # Upcoming flights: one more fare observed right now
    days_left = (dep - now_np) / np.timedelta64(86400, "s")
    future = days_left > 0
    now_price = np.round(base * price_multiplier(np.maximum(days_left, 0), dow, hour, festival, effect,
                                                 rng.lognormal(0, 0.025, n)))
    now_rows = pd.DataFrame({
        "flight_id": flights["id"].to_numpy()[future],
        "price": now_price[future],
        "days_to_departure": np.floor(days_left[future]).astype(int),
        "recorded_at": pd.Timestamp(now).tz_convert("UTC"),
    })
    history = pd.concat([history, now_rows], ignore_index=True)

    flights = flights.copy()
    last_checkpoint = price[:, -1]          # d = 0 fare
    flights["current_price"] = np.where(future, now_price, last_checkpoint)
    flights["base_price"] = flights["base_price"].round(2)
    return flights, history