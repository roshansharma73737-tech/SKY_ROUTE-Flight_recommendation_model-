"""Everything the API endpoints need: search, ranked recommendations, alternatives,
flight details, price trend and advice, delay risk."""
import logging
import math
import statistics
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException

from app.core.db import DISTANCE_SQL, SessionLocal, fetch_all, fetch_one
from app.core.security import UserContext
from app.ML.personalizer import personalizer ,  delay_predictor
from app.ML.price_predictor import price_predictor
from recommender_service.app.ML.delay_predictor import date_window, nearby_airports
from app.models.user_search import UserSearch
from app.services import ranking_service, routing_service

log = logging.getLogger("skyroute.recommendations")
TZ = routing_service.TZ


# ---------------------------------------------------------------- helpers
def _airport_id(network, code: str) -> int:
    airport_id = network.by_code.get(code.upper())
    if airport_id is None:
        raise HTTPException(status_code=404, detail=f"Unknown airport {code.upper()}")
    return airport_id


def _check_day(day: date) -> date:
    today = datetime.now(TZ).date()
    if day < today:
        raise HTTPException(status_code=400, detail="Travel date is in the past")
    if day > today + timedelta(days=365):
        raise HTTPException(status_code=400, detail="Travel date is too far ahead")
    return today


def _flight_row(db, flight_id: int) -> dict:
    row = fetch_one(db, f"""
        SELECT f.id AS flight_id, f.flight_number, f.airline_id, al.code AS airline_code, al.name AS airline,
               al.delay_factor, f.origin_id, ao.code AS origin_code, ao.city AS origin_city,
               f.destination_id, ad.code AS destination_code, ad.city AS destination_city,
               f.departure_time, f.arrival_time, f.duration_minutes, f.cabin_class,
               f.base_price, f.current_price, f.available_seats AS seats_left, f.total_seats, f.is_active,
               COALESCE(fs.status, 'ON_TIME') AS status, COALESCE(fs.delay_minutes, 0) AS delay_minutes,
               {DISTANCE_SQL} AS distance_km
        FROM flights f
        JOIN airlines al ON al.id = f.airline_id
        JOIN airports ao ON ao.id = f.origin_id
        JOIN airports ad ON ad.id = f.destination_id
        LEFT JOIN flight_status fs ON fs.flight_id = f.id
        WHERE f.id = :id""", {"id": flight_id})
    if not row:
        raise HTTPException(status_code=404, detail="Flight not found")
    return row


def _days_left(flight: dict) -> float:
    return (flight["departure_time"] - datetime.now(timezone.utc)).total_seconds() / 86400


def log_search(user_id, origin, destination, day, passengers, sort) -> None:
    """Runs after the response is sent. Only an explicit sort choice is stored, because that is
    what the preference model learns from."""
    try:
        with SessionLocal() as db:
            db.add(UserSearch(user_id=user_id, origin_code=origin, destination_code=destination,
                              travel_date=day, passengers=passengers, sort_priority=sort))
            db.commit()
    except Exception as exc:
        log.warning("Could not log search: %s", exc)


# ---------------------------------------------------------------- search
def search(db, user: UserContext, *, origin: str, destination: str, day: date, passengers: int = 1,
           cabin: str | None = None, mode: str = "best", limit: int | None = None) -> dict:
    if origin.upper() == destination.upper():
        raise HTTPException(status_code=400, detail="Origin and destination must be different")
    network = routing_service.get_network(db)
    o, d = _airport_id(network, origin), _airport_id(network, destination)
    today = _check_day(day)

    items = routing_service.search_itineraries(db, network, o, d, day, passengers, cabin)
    weights, personalization = None, None
    if mode == "best" and items:
        context = {"days_ahead": (day - today).days, "passengers": passengers,
                   "travel_dow": day.weekday(), "distance_km": network.distance(o, d)}
        weights, personalization = personalizer.weights(db, user.user_id, context)

    ranked = ranking_service.rank(items, mode, weights)
    prices = [i["price_per_person"] for i in ranked]
    total = len(ranked)
    return {
        "query": {"origin": origin.upper(), "destination": destination.upper(), "date": day,
                  "passengers": passengers, "cabin_class": cabin, "sort": mode},
        "count": total,
        "direct_count": sum(1 for i in ranked if i["stops"] == 0),
        "connecting_count": sum(1 for i in ranked if i["stops"] > 0),
        "price_summary": ({"lowest": min(prices), "median": float(statistics.median(prices)), "highest": max(prices)}
                          if prices else None),
        "personalization": personalization,
        "message": None if ranked else "No flights found for this route and date. Try nearby dates or airports.",
        "itineraries": ranked[:limit] if limit else ranked,
    }


# ---------------------------------------------------------------- alternatives
def alternatives(db, user: UserContext, *, origin: str, destination: str, day: date, passengers: int = 1) -> dict:
    network = routing_service.get_network(db)
    o, d = _airport_id(network, origin), _airport_id(network, destination)
    if o == d:
        raise HTTPException(status_code=400, detail="Origin and destination must be different")
    today = _check_day(day)

    def cheapest(from_id: int, to_id: int, on_day: date):
        options = routing_service.search_itineraries(db, network, from_id, to_id, on_day, passengers)
        return (min(options, key=lambda i: (i["price_per_person"], i["total_duration_minutes"])) if options else None), options

    base, _ = cheapest(o, d, day)
    base_price = base["price_per_person"] if base else None

    dates = []
    for other in date_window(day, today):
        best, options = cheapest(o, d, other)
        if best and (base_price is None or best["price_per_person"] < base_price):
            dates.append({"date": other, "cheapest_price": best["price_per_person"],
                          "fastest_minutes": min(i["total_duration_minutes"] for i in options),
                          "saving": round(base_price - best["price_per_person"], 0) if base_price else 0.0,
                          "has_direct": any(i["stops"] == 0 for i in options)})

    airports = []
    for oo, km_o in [(o, 0.0)] + nearby_airports(network, o):
        for dd, km_d in [(d, 0.0)] + nearby_airports(network, d):
            if (oo, dd) == (o, d) or oo == dd:
                continue
            best, _ = cheapest(oo, dd, day)
            if best and (base_price is None or best["price_per_person"] < base_price):
                a, b = network.airports[oo], network.airports[dd]
                extra = km_o + km_d
                airports.append({
                    "origin": a["code"].strip(), "destination": b["code"].strip(),
                    "cheapest_price": best["price_per_person"],
                    "saving": round(base_price - best["price_per_person"], 0) if base_price else 0.0,
                    "extra_ground_km": round(extra, 0),
                    "note": f"Fly {a['city']} to {b['city']} instead (about {extra:.0f} km of extra ground travel)"})

    return {
        "origin": origin.upper(), "destination": destination.upper(), "date": day, "cheapest_price": base_price,
        "date_alternatives": sorted(dates, key=lambda x: -x["saving"])[:5],
        "airport_alternatives": sorted(airports, key=lambda x: -x["saving"])[:5],
    }


# ---------------------------------------------------------------- one flight
def flight_detail(db, flight_id: int) -> dict:
    f = _flight_row(db, flight_id)
    risk = float(delay_predictor.predict([f])[0])
    bookable = (f["is_active"] and f["seats_left"] > 0 and f["status"] in ("ON_TIME", "DELAYED")
                and f["departure_time"] - datetime.now(timezone.utc) > timedelta(minutes=routing_service.BOOKING_CLOSES_MIN))
    return {
        "flight_id": f["flight_id"], "flight_number": f["flight_number"], "airline": f["airline"],
        "airline_code": f["airline_code"].strip(),
        "origin": {"code": f["origin_code"].strip(), "city": f["origin_city"]},
        "destination": {"code": f["destination_code"].strip(), "city": f["destination_city"]},
        "departure_time": f["departure_time"], "arrival_time": f["arrival_time"],
        "duration_minutes": f["duration_minutes"], "cabin_class": f["cabin_class"],
        "base_price": f["base_price"], "current_price": f["current_price"],
        "seats_left": f["seats_left"], "total_seats": f["total_seats"],
        "status": f["status"], "delay_minutes": f["delay_minutes"],
        "delay_risk": round(risk, 3), "delay_level": delay_predictor.level(risk),
        "distance_km": round(f["distance_km"], 1), "bookable": bool(bookable),
    }


def _fare_change_pct(history: list[dict], current: float, hours: int) -> float | None:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    older = [h for h in history if h["recorded_at"] <= cutoff]
    if not older or older[-1]["price"] <= 0:
        return None
    return round((current / older[-1]["price"] - 1) * 100, 1)


def _history(db, flight_id: int) -> list[dict]:
    return fetch_all(db, """SELECT price, days_to_departure, recorded_at FROM price_history
                             WHERE flight_id = :id ORDER BY recorded_at""", {"id": flight_id})


def price_trend(db, flight_id: int) -> dict:
    f = _flight_row(db, flight_id)
    history = _history(db, flight_id)
    current = f["current_price"]
    prices = [h["price"] for h in history] or [current]

    step = max(1, math.ceil(len(history) / 80))
    shown = history[::step]
    if history and shown[-1] is not history[-1]:
        shown.append(history[-1])

    change_3d = _fare_change_pct(history, current, 72)
    trend = "unknown" if change_3d is None else "rising" if change_3d > 3 else "falling" if change_3d < -3 else "stable"

    days_now = _days_left(f)
    now = datetime.now(timezone.utc)
    forecast = [{"date": (now + timedelta(days=days_now - left)).astimezone(TZ).date().isoformat(),
                 "days_to_departure": left, "expected_price": price}
                for left, price in price_predictor.forecast_curve(f, days_now)]
    return {
        "flight_id": flight_id, "current_price": current,
        "lowest": min(prices), "highest": max(prices), "average": round(sum(prices) / len(prices), 2),
        "change_24h_pct": _fare_change_pct(history, current, 24), "trend": trend,
        "history": [{"recorded_at": h["recorded_at"], "price": h["price"], "days_to_departure": h["days_to_departure"]} for h in shown],
        "forecast": forecast,
        "model": "gradient_boosting" if price_predictor.available else "rule_based",
    }


def price_advice(db, flight_id: int) -> dict:
    f = _flight_row(db, flight_id)
    advice = price_predictor.advice(f, _days_left(f))
    recent = _fare_change_pct(_history(db, flight_id), f["current_price"], 24)
    if recent is not None and abs(recent) >= 3:
        advice["reasons"].append(f"This fare has moved {recent:+.0f}% in the last 24 hours.")
    return {"flight_id": flight_id, "current_price": f["current_price"], **advice}


# ---------------------------------------------------------------- delay risk
_BANDS = {"morning": [5, 6, 7, 8, 9, 10, 11], "afternoon": [12, 13, 14, 15, 16],
          "evening": [17, 18, 19, 20, 21, 22], "night": [23, 0, 1, 2, 3, 4]}


def _late_rate(db, where: str, params: dict) -> tuple[float | None, int]:
    row = fetch_one(db, f"""SELECT avg((s.delay_minutes >= 15)::int)::float8 AS rate, count(*)::int AS n
                             FROM flight_status s JOIN flights f ON f.id = s.flight_id
                            WHERE s.status = 'ARRIVED' {where}""", params)
    return (row["rate"], row["n"]) if row and row["n"] else (None, 0)


def _factor(name: str, label: str, rate: float | None, n: int, overall: float | None) -> dict | None:
    if rate is None or overall is None or n < 20:
        return None
    impact = "higher" if rate > overall * 1.1 else "lower" if rate < overall * 0.9 else "neutral"
    return {"factor": name, "impact": impact,
            "detail": f"{label}: {rate * 100:.0f}% of past flights left 15+ minutes late (all flights: {overall * 100:.0f}%)"}


def delay_risk(db, flight_id: int) -> dict:
    f = _flight_row(db, flight_id)
    probability = float(delay_predictor.predict([f])[0])
    overall, _ = _late_rate(db, "", {})
    hour = f["departure_time"].astimezone(TZ).hour
    band = next(name for name, hours in _BANDS.items() if hour in hours)

    factors = [x for x in (
        _factor("Airline record", f["airline"], *_late_rate(db, "AND f.airline_id = :a", {"a": f["airline_id"]}), overall),
        _factor("Route record", f"{f['origin_code'].strip()} to {f['destination_code'].strip()}",
                *_late_rate(db, "AND f.origin_id = :o AND f.destination_id = :d",
                            {"o": f["origin_id"], "d": f["destination_id"]}), overall),
        _factor("Time of day", f"{band.capitalize()} departures",
                *_late_rate(db, "AND EXTRACT(HOUR FROM f.departure_time AT TIME ZONE 'Asia/Kolkata')::int = ANY(:h)",
                            {"h": _BANDS[band]}), overall),
    ) if x]
    return {"flight_id": flight_id, "probability": round(probability, 3), "level": delay_predictor.level(probability),
            "status": f["status"], "delay_minutes": f["delay_minutes"], "model": delay_predictor.model_name,
            "factors": factors}