"""Live fare simulation. Every few minutes a random batch of upcoming flights gets a new fare.
Several API workers may run this, so a PostgreSQL advisory lock makes sure only one does the work."""
import logging
from datetime import datetime, timezone

import numpy as np
from sqlalchemy import insert, text, update

from app.core.config import settings
from app.core.db import SessionLocal, fetch_all
from app.models.flight import Flight
from app.models.price_history import PriceHistory
from app.services.price_simulator_service import next_price

log = logging.getLogger("skyroute.tasks.prices")
LOCK_KEY = 7101
MIN_CHANGE = 0.002           # changes under 0.2% are ignored
HISTORY_KEEP_DAYS = 240      # covers the training window (departed flights + their booking window)
_rng = np.random.default_rng()


def run() -> int:
    with SessionLocal() as db:
        if not db.execute(text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": LOCK_KEY}).scalar():
            return 0
        flights = fetch_all(db, """SELECT id, base_price, current_price, total_seats, available_seats, departure_time
                                     FROM flights WHERE is_active AND departure_time > now() + interval '1 hour'
                                     ORDER BY random() LIMIT :n""", {"n": settings.price_update_batch})
        now = datetime.now(timezone.utc)
        updates, history = [], []
        for f in flights:
            days_left = (f["departure_time"] - now).total_seconds() / 86400
            sold = 1 - f["available_seats"] / f["total_seats"] if f["total_seats"] else 0
            price = next_price(f["current_price"], f["base_price"], days_left, sold, _rng)
            if abs(price / f["current_price"] - 1) >= MIN_CHANGE:
                updates.append({"id": f["id"], "current_price": price})
                history.append({"flight_id": f["id"], "price": price, "days_to_departure": int(days_left), "recorded_at": now})
        if updates:
            db.execute(update(Flight), updates)
            db.execute(insert(PriceHistory), history)
        db.commit()
        log.info("Updated %d fares", len(updates))
        return len(updates)


def purge_old_history() -> int:
    """Keeps the price_history table from growing forever."""
    with SessionLocal() as db:
        deleted = db.execute(text("DELETE FROM price_history WHERE recorded_at < now() - make_interval(days => :d)"),
                             {"d": HISTORY_KEEP_DAYS}).rowcount
        db.commit()
        log.info("Purged %d old price points", deleted)
        return deleted