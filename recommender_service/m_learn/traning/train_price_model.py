"""Learns how fares move as departure gets closer.

Target: price / base_price (the "fare multiplier"), so one model works for every route.
Run from recommender-py/:   python -m ml.training.train_price_model
"""
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import GroupShuffleSplit

from m_learn.features.features_engineering import PRICE_FEATURES, price_features
from m_learn.traning.common import add_distance, read_sql, save_model

SQL = """
SELECT h.flight_id, h.price, h.days_to_departure, f.base_price, f.departure_time,
       f.airline_id, f.origin_id, f.destination_id,
       ao.latitude AS o_lat, ao.longitude AS o_lon, ad.latitude AS d_lat, ad.longitude AS d_lon
FROM flightdata.price_history h
JOIN flightdata.flights  f  ON f.id = h.flight_id
JOIN flightdata.airports ao ON ao.id = f.origin_id
JOIN flightdata.airports ad ON ad.id = f.destination_id
WHERE h.days_to_departure BETWEEN 0 AND 90 AND f.base_price > 0
"""


def main():
    df = add_distance(read_sql(SQL))
    print(f"{len(df):,} fare observations from {df['flight_id'].nunique():,} flights")
    X = price_features(df)
    y = (df["price"].astype(float) / df["base_price"].astype(float)).to_numpy()

    # Whole flights go to either train or test, so the model is judged on flights it never saw
    train_idx, test_idx = next(GroupShuffleSplit(test_size=0.2, random_state=42).split(X, y, groups=df["flight_id"]))
    model = HistGradientBoostingRegressor(max_iter=400, learning_rate=0.08, max_leaf_nodes=31,
                                          early_stopping=True, validation_fraction=0.1, random_state=42)
    model.fit(X.iloc[train_idx], y[train_idx])

    pred = model.predict(X.iloc[test_idx])
    actual = y[test_idx]
    base = df["base_price"].astype(float).to_numpy()[test_idx]

    # Naive comparison: average multiplier for each "days to departure"
    naive_table = df.iloc[train_idx].assign(m=y[train_idx]).groupby("days_to_departure")["m"].mean()
    naive = df.iloc[test_idx]["days_to_departure"].map(naive_table).fillna(y[train_idx].mean()).to_numpy()

    metrics = {
        "mae_multiplier": round(float(mean_absolute_error(actual, pred)), 4),
        "mape": round(float(np.mean(np.abs(pred - actual) / actual)), 4),
        "mae_inr": round(float(np.mean(np.abs(pred - actual) * base)), 1),
        "r2": round(float(r2_score(actual, pred)), 4),
        "naive_days_only_mape": round(float(np.mean(np.abs(naive - actual) / actual)), 4),
        "test_rows": int(len(test_idx)),
    }
    save_model("price", model, PRICE_FEATURES, metrics, len(df))


if __name__ == "__main__":
    main()