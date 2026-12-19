"""Settings shared by every generator. Reads the same .env file as the FastAPI service."""
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import URL

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / "recommender-py" / ".env")

SEED = int(os.getenv("DATA_SEED", "42"))   # same seed = same data every time
TZ = ZoneInfo("Asia/Kolkata")

DAYS_PAST = 150          # departed flights: training data for price and delay models
DAYS_FUTURE = 45         # bookable flights
SEATS_PER_FLIGHT = 120   # 20 rows x 6 seats (A-F)

# Days before departure at which a fare is recorded for each flight
CHECKPOINTS = [60, 50, 42, 35, 28, 21, 17, 14, 11, 9, 7, 5, 4, 3, 2, 1, 0]

# (month, day) of major Indian holidays. Fares rise within 3 days of these.
FESTIVALS = [(1, 1), (1, 26), (3, 4), (8, 15), (8, 28), (10, 20), (11, 8), (12, 25), (12, 31)]

# Synthetic users get ids from this number up, so they never clash with real user ids
SYNTHETIC_USER_BASE = 1_000_000_000


def get_engine():
    url = URL.create(
        "postgresql+psycopg2",
        username=os.environ["FASTAPI_DB_USER"],
        password=os.environ["FASTAPI_DB_PASSWORD"],
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "5432")),
        database=os.getenv("DB_NAME", "skyroute"),
    )
    return create_engine(url, connect_args={"options": "-c search_path=flightdata"})