"""Shared helpers for the three training scripts."""
import json
from datetime import datetime, timezone

import joblib
import pandas as pd
from sqlalchemy import text

from app.core.config import settings
from app.core.db import engine
from m_learn.features.features_engineering import haversine_km


def read_sql(sql: str) -> pd.DataFrame:
    with engine.connect() as conn:
        return pd.read_sql(text(sql), conn)


def add_distance(df: pd.DataFrame) -> pd.DataFrame:
    df["distance_km"] = haversine_km(df["o_lat"].astype(float), df["o_lon"].astype(float),
                                     df["d_lat"].astype(float), df["d_lon"].astype(float))
    return df


def save_model(name: str, model, features: list[str], metrics: dict, rows: int, extra: dict | None = None) -> None:
    settings.model_dir.mkdir(parents=True, exist_ok=True)
    bundle = {"model": model, "features": features, "metrics": metrics, "rows": rows,
              "trained_at": datetime.now(timezone.utc).isoformat(), **(extra or {})}
    joblib.dump(bundle, settings.model_dir / f"{name}_model.joblib")
    # A readable copy of the numbers, next to the model
    summary = {k: v for k, v in bundle.items() if k != "model"}
    (settings.model_dir / f"{name}_model.json").write_text(json.dumps(summary, indent=2))
    print(f"Saved {name} model -> {settings.model_dir / (name + '_model.joblib')}")
    print(json.dumps(metrics, indent=2))