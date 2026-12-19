"""Live flight status simulation: flights depart and arrive on time, and some upcoming flights
get delayed with a chance that follows the delay model."""
import logging

import numpy as np
from sqlalchemy import text

from app.core.db import DISTANCE_SQL, SessionLocal, fetch_all
from app.ML.delay_predictor import delay_predictor

log = logging.getLogger("skyroute.tasks.delays")
LOCK_KEY = 7102
CHANCE_PER_RUN = 0.012   # over the 6 hours before departure (72 runs) about "probability" of flights end up late
REASONS = ["Air traffic congestion", "Late arriving aircraft", "Weather", "Technical check"]
_rng = np.random.default_rng()


def run() -> dict:
    with SessionLocal() as db:
        if not db.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}).scalar():
            return {}
        departed = db.execute(text("""
            UPDATE flight_status s SET status = 'DEPARTED', updated_at = now() FROM flights f
             WHERE f.id = s.flight_id AND s.status IN ('ON_TIME', 'DELAYED')
               AND f.departure_time <= now() AND f.arrival_time > now()""")).rowcount
        arrived = db.execute(text("""
            UPDATE flight_status s SET status = 'ARRIVED', updated_at = now() FROM flights f
             WHERE f.id = s.flight_id AND s.status IN ('ON_TIME', 'DELAYED', 'DEPARTED')
               AND f.arrival_time <= now()""")).rowcount
        closed = db.execute(text("UPDATE flights SET is_active = FALSE WHERE is_active AND departure_time <= now()")).rowcount

        candidates = fetch_all(db, f"""
            SELECT f.id AS flight_id, f.airline_id, f.origin_id, f.destination_id, f.departure_time,
                   al.delay_factor, {DISTANCE_SQL} AS distance_km
              FROM flights f
              JOIN flight_status s ON s.flight_id = f.id
              JOIN airlines al ON al.id = f.airline_id
              JOIN airports ao ON ao.id = f.origin_id
              JOIN airports ad ON ad.id = f.destination_id
             WHERE f.is_active AND s.status = 'ON_TIME'
               AND f.departure_time > now() AND f.departure_time < now() + interval '6 hours'
             ORDER BY random() LIMIT 300""")
        delayed = []
        if candidates:
            for flight, p in zip(candidates, delay_predictor.predict(candidates)):
                if _rng.random() < float(p) * CHANCE_PER_RUN:
                    delayed.append({"id": flight["flight_id"], "m": int(min(15 + _rng.exponential(40), 240)),
                                    "r": str(_rng.choice(REASONS))})
        if delayed:
            db.execute(text("""UPDATE flight_status SET status = 'DELAYED', delay_minutes = :m,
                               delay_reason = :r, updated_at = now() WHERE flight_id = :id"""), delayed)
        db.commit()
        log.info("Status update: %d departed, %d arrived, %d closed for booking, %d newly delayed",
                 departed, arrived, closed, len(delayed))
        return {"departed": departed, "arrived": arrived, "closed": closed, "delayed": len(delayed)}