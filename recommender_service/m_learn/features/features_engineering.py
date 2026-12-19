"""One place that turns raw flight data into model inputs.
Training scripts and the running API both use these functions, so they can never disagree."""
import numpy as np
import pandas as pd

TZ_NAME = "Asia/Kolkata"

# (month, day) of major Indian holidays. Keep in sync with data_gen/config.py.
FESTIVALS = [(1, 1), (1, 26), (3, 4), (8, 15), (8, 28), (10, 20), (11, 8), (12, 25), (12, 31)]

PRICE_FEATURES = ["days_to_departure", "dep_hour", "dep_dow", "is_festival", "distance_km",
                  "airline_id", "origin_id", "destination_id"]
DELAY_FEATURES = ["airline_id", "origin_id", "destination_id", "dep_hour", "dep_dow", "is_monsoon", "distance_km"]
RANKER_FEATURES = ["days_ahead", "passengers", "travel_dow", "distance_km"]
SORT_CLASSES = ["best", "cheapest", "fastest", "fewest_stops"]


def haversine_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * np.arcsin(np.sqrt(a))


def _local(departure_time) -> pd.Series:
    return pd.to_datetime(departure_time, utc=True).dt.tz_convert(TZ_NAME)


def is_festival(local_dates: pd.Series) -> np.ndarray:
    """True when a date is within 3 days of a holiday."""
    dates = pd.DatetimeIndex(pd.to_datetime(local_dates).dt.tz_localize(None).dt.normalize())
    flag = np.zeros(len(dates), dtype=bool)
    if not len(dates):
        return flag
    for month, day in FESTIVALS:
        for year in range(int(dates.year.min()) - 1, int(dates.year.max()) + 2):
            flag |= np.abs((dates - pd.Timestamp(year=year, month=month, day=day)).days) <= 3
    return flag


def price_features(df: pd.DataFrame) -> pd.DataFrame:
    """Needs: days_to_departure, departure_time, distance_km, airline_id, origin_id, destination_id."""
    local = _local(df["departure_time"])
    out = pd.DataFrame({
        "days_to_departure": df["days_to_departure"].astype(float).to_numpy(),
        "dep_hour": local.dt.hour.to_numpy(),
        "dep_dow": local.dt.day_of_week.to_numpy(),
        "is_festival": is_festival(local).astype(int),
        "distance_km": df["distance_km"].astype(float).to_numpy(),
        "airline_id": df["airline_id"].astype(int).to_numpy(),
        "origin_id": df["origin_id"].astype(int).to_numpy(),
        "destination_id": df["destination_id"].astype(int).to_numpy(),
    })
    return out[PRICE_FEATURES]


def delay_features(df: pd.DataFrame) -> pd.DataFrame:
    """Needs: departure_time, distance_km, airline_id, origin_id, destination_id."""
    local = _local(df["departure_time"])
    out = pd.DataFrame({
        "airline_id": df["airline_id"].astype(int).to_numpy(),
        "origin_id": df["origin_id"].astype(int).to_numpy(),
        "destination_id": df["destination_id"].astype(int).to_numpy(),
        "dep_hour": local.dt.hour.to_numpy(),
        "dep_dow": local.dt.day_of_week.to_numpy(),
        "is_monsoon": local.dt.month.isin([6, 7, 8, 9]).astype(int).to_numpy(),
        "distance_km": df["distance_km"].astype(float).to_numpy(),
    })
    return out[DELAY_FEATURES]


def ranker_features(df: pd.DataFrame) -> pd.DataFrame:
    """Needs: days_ahead, passengers, travel_dow, distance_km."""
    return df[RANKER_FEATURES].astype(float)