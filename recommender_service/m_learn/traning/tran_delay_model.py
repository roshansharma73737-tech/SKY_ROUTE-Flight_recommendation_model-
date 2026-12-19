"""Predicts the chance that a flight leaves 15+ minutes late.

Judged on the most recent 20% of departed flights (trained only on older ones),
the way it will be used: predicting the future from the past.
Run from recommender-py/:   python -m ml.training.train_delay_model
"""
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score

from m_learn.features.features_engineering import DELAY_FEATURES, delay_features
from m_learn.traning.common import add_distance, read_sql, save_model

SQL = """
SELECT f.id AS flight_id, f.departure_time, f.airline_id, f.origin_id, f.destination_id,
       s.delay_minutes,
       ao.latitude AS o_lat, ao.longitude AS o_lon, ad.latitude AS d_lat, ad.longitude AS d_lon
FROM flightdata.flight_status s
JOIN flightdata.flights  f  ON f.id = s.flight_id
JOIN flightdata.airports ao ON ao.id = f.origin_id
JOIN flightdata.airports ad ON ad.id = f.destination_id
WHERE s.status = 'ARRIVED'
ORDER BY f.departure_time
"""


def main():
    df = add_distance(read_sql(SQL))
    X = delay_features(df)
    y = (df["delay_minutes"] >= 15).astype(int).to_numpy()
    print(f"{len(df):,} departed flights, {y.mean():.1%} were 15+ minutes late")

    cut = int(len(df) * 0.8)  # rows are ordered by departure time
    model = HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, max_depth=6,
                                           l2_regularization=1.0, early_stopping=True,
                                           validation_fraction=0.1, random_state=42)
    model.fit(X.iloc[:cut], y[:cut])
    p = model.predict_proba(X.iloc[cut:])[:, 1]
    actual = y[cut:]

    metrics = {
        "roc_auc": round(float(roc_auc_score(actual, p)), 4),
        "average_precision": round(float(average_precision_score(actual, p)), 4),
        "brier_score": round(float(brier_score_loss(actual, p)), 4),
        "brier_score_always_predict_average": round(float(brier_score_loss(actual, [y[:cut].mean()] * len(actual))), 4),
        "late_rate_actual": round(float(actual.mean()), 4),
        "late_rate_predicted": round(float(p.mean()), 4),
        "test_rows": int(len(actual)),
    }
    save_model("delay", model, DELAY_FEATURES, metrics, len(df))


if __name__ == "__main__":
    main()