"""Airlines. price_factor: higher = more expensive. delay_factor: higher = more often late."""
import pandas as pd

AIRLINES = [
    # code, name, price_factor, delay_factor
    ("6E", "IndiGo", 0.95, 0.90),
    ("AI", "Air India", 1.15, 1.05),
    ("QP", "Akasa Air", 0.92, 0.80),
    ("SG", "SpiceJet", 0.88, 1.35),
    ("IX", "Air India Express", 0.90, 1.10),
]


def build_airlines() -> pd.DataFrame:
    df = pd.DataFrame(AIRLINES, columns=["code", "name", "price_factor", "delay_factor"])
    df.insert(0, "id", range(1, len(df) + 1))
    return df