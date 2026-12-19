"""Learns which sort order a traveller tends to want (cheapest, fastest, best, fewest stops)
from the trip they are searching for: how far ahead, how many people, which weekday, how far.
The ranking service uses this to tune how it weighs price, time, stops and delay risk.

Learns from the user_searches table. Real searches logged by the site are included, so
re-run this now and then:   python -m ml.training.train_ranker
"""
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score, log_loss
from sklearn.model_selection import train_test_split

from m_learn.features.features_engineering import RANKER_FEATURES, SORT_CLASSES, haversine_km, ranker_features
from m_learn.traning.common import read_sql, save_model

SQL = """
SELECT s.passengers, s.sort_priority,
       (s.travel_date - s.created_at::date)        AS days_ahead,
       EXTRACT(ISODOW FROM s.travel_date)::int - 1 AS travel_dow,
       ao.latitude AS o_lat, ao.longitude AS o_lon, ad.latitude AS d_lat, ad.longitude AS d_lon
FROM flightdata.user_searches s
JOIN flightdata.airports ao ON ao.code = s.origin_code
JOIN flightdata.airports ad ON ad.code = s.destination_code
WHERE s.sort_priority IN ('best', 'cheapest', 'fastest', 'fewest_stops') AND s.travel_date >= s.created_at::date
"""


def main():
    df = read_sql(SQL)
    df["distance_km"] = haversine_km(df["o_lat"].astype(float), df["o_lon"].astype(float),
                                     df["d_lat"].astype(float), df["d_lon"].astype(float))
    X, y = ranker_features(df), df["sort_priority"]
    print(f"{len(df):,} searches with a chosen sort order")
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    model = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.08, max_depth=4,
                                           l2_regularization=1.0, early_stopping=True, random_state=42)
    model.fit(X_train, y_train)
    proba = model.predict_proba(X_test)
    majority = y_train.value_counts(normalize=True)

    metrics = {
        "accuracy": round(float(accuracy_score(y_test, model.predict(X_test))), 4),
        "accuracy_always_predict_most_common": round(float((y_test == majority.index[0]).mean()), 4),
        "log_loss": round(float(log_loss(y_test, proba, labels=model.classes_)), 4),
        "log_loss_always_predict_average": round(float(log_loss(
            y_test, np.tile(majority.reindex(model.classes_).to_numpy(), (len(y_test), 1)), labels=model.classes_)), 4),
        "classes": list(model.classes_),
        "test_rows": int(len(y_test)),
    }
    assert set(model.classes_) <= set(SORT_CLASSES)
    save_model("ranker", model, RANKER_FEATURES, metrics, len(df), {"classes": list(model.classes_)})


if __name__ == "__main__":
    main()