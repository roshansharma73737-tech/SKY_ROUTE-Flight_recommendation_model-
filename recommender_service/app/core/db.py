from decimal import Decimal

from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_engine(
    URL.create(
        "postgresql+psycopg2",
        username=settings.fastapi_db_user,
        password=settings.fastapi_db_password,
        host=settings.db_host,
        port=settings.db_port,
        database=settings.db_name,
    ),
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    pool_pre_ping=True,
    pool_recycle=1800,
    # This service only sees flightdata. Queries longer than 10 seconds are cancelled.
    connect_args={"options": "-c search_path=flightdata -c statement_timeout=10000"},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

# Distance in km between the airports aliased as ao (origin) and ad (destination)
DISTANCE_SQL = """2 * 6371 * asin(sqrt(
    power(sin(radians(ad.latitude::float8 - ao.latitude::float8) / 2), 2) +
    cos(radians(ao.latitude::float8)) * cos(radians(ad.latitude::float8)) *
    power(sin(radians(ad.longitude::float8 - ao.longitude::float8) / 2), 2)))"""


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _plain(row) -> dict:
    return {k: float(v) if isinstance(v, Decimal) else v for k, v in dict(row).items()}


def fetch_all(db, sql: str, params: dict | None = None) -> list[dict]:
    return [_plain(r) for r in db.execute(text(sql), params or {}).mappings().all()]


def fetch_one(db, sql: str, params: dict | None = None) -> dict | None:
    row = db.execute(text(sql), params or {}).mappings().first()
    return _plain(row) if row else None


def check_db() -> bool:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return True