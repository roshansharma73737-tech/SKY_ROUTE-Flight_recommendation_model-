"""Fills the flightdata schema with synthetic data.

    python -m data_gen.generate_all                 first run
    python -m data_gen.generate_all --reset         wipe flightdata tables and regenerate

--reset refuses to run if any booking already points at a flight.
"""
import argparse
import io
import time
from datetime import datetime, timezone

import numpy as np
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from .config import DAYS_FUTURE, DAYS_PAST, SEED, get_engine
from .generate_airlines import build_airlines
from .generate_airports import build_airports, build_routes
from .generate_delays import build_delays
from .generate_flights import build_flights
from .generate_price_history import apply_prices
from .generate_seats import build_seats
from .generate_user_searches import build_user_searches

# Order matters because of foreign keys
TABLES_DELETE_ORDER = ["chat_messages", "user_searches", "flight_status", "price_history", "seats",
                       "flights", "airlines", "airports"]


def copy_df(engine, table, df, columns):
    """Fast bulk insert with COPY."""
    buffer = io.StringIO()
    df[columns].to_csv(buffer, index=False, header=False)
    buffer.seek(0)
    raw = engine.raw_connection()
    try:
        with raw.cursor() as cur:
            cur.copy_expert(f"COPY flightdata.{table} ({', '.join(columns)}) FROM STDIN WITH (FORMAT csv)", buffer)
        raw.commit()
    finally:
        raw.close()
    print(f"  {table:<15} {len(df):>9,} rows")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="delete existing flightdata rows first")
    parser.add_argument("--days-past", type=int, default=DAYS_PAST)
    parser.add_argument("--days-future", type=int, default=DAYS_FUTURE)
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()

    engine = get_engine()
    with engine.connect() as conn:
        existing = conn.execute(text("SELECT count(*) FROM flights")).scalar()
    if existing and not args.reset:
        raise SystemExit(f"flightdata already has {existing:,} flights. Use --reset to regenerate.")
    if existing:
        try:
            with engine.begin() as conn:
                for table in TABLES_DELETE_ORDER:
                    conn.execute(text(f"DELETE FROM flightdata.{table}"))
        except IntegrityError:
            raise SystemExit("Cannot reset: bookings already exist for these flights.")
        print("Old flightdata rows deleted")

    started = time.time()
    rng = np.random.default_rng(args.seed)
    now = datetime.now(timezone.utc).replace(microsecond=0)

    airports, airlines = build_airports(), build_airlines()
    routes = build_routes(airports)
    flights = build_flights(airlines, routes, now, rng, args.days_past, args.days_future)
    flights, history = apply_prices(flights, now, rng)
    status = build_delays(flights, airlines, airports, now, rng)

    upcoming = flights[flights["is_active"]]
    seats, sold = build_seats(upcoming, now, rng)
    flights.loc[upcoming.index, "available_seats"] = upcoming["total_seats"].to_numpy() - sold
    searches = build_user_searches(routes, airports, now, rng)

    print(f"Writing {len(airports)} airports, {len(airlines)} airlines, {len(routes)} routes ...")
    copy_df(engine, "airports", airports, ["id", "code", "name", "city", "state", "latitude", "longitude"])
    copy_df(engine, "airlines", airlines, ["id", "code", "name", "price_factor", "delay_factor"])
    copy_df(engine, "flights", flights, [
        "id", "flight_number", "airline_id", "origin_id", "destination_id", "departure_time", "arrival_time",
        "duration_minutes", "stops", "cabin_class", "base_price", "current_price", "total_seats",
        "available_seats", "is_active"])
    copy_df(engine, "seats", seats, ["flight_id", "seat_no", "seat_type", "extra_price", "is_available"])
    copy_df(engine, "price_history", history, ["flight_id", "price", "days_to_departure", "recorded_at"])
    copy_df(engine, "flight_status", status, ["flight_id", "status", "delay_minutes", "delay_reason", "updated_at"])
    copy_df(engine, "user_searches", searches, ["user_id", "origin_code", "destination_code", "travel_date",
                                                "passengers", "sort_priority", "created_at"])

    with engine.begin() as conn:  # explicit ids were used, so move the counters forward
        for table in ["airports", "airlines", "flights"]:
            conn.execute(text(f"SELECT setval(pg_get_serial_sequence('flightdata.{table}', 'id'), "
                              f"(SELECT max(id) FROM flightdata.{table}))"))
    raw = engine.raw_connection()
    raw.autocommit = True
    with raw.cursor() as cur:
        for table in ["flights", "seats", "price_history", "flight_status", "user_searches"]:
            cur.execute(f"ANALYZE flightdata.{table}")
    raw.close()
    print(f"Done in {time.time() - started:.1f}s. Next: train the models (python -m ml.training.train_price_model).")


if __name__ == "__main__":
    main()