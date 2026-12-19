"""Finds itineraries between two airports: direct flights and one-stop connections.

The route network is a NetworkX graph (airports are nodes, "a direct flight exists" are edges,
edge weight = distance in km). Dijkstra-based shortest simple paths give the candidate routes
(direct, or via a hub), and the shortest distance in the network is the yardstick for how much
of a detour a connection is.
"""
import threading
import time
from collections import defaultdict
from datetime import date, datetime, time as dtime, timedelta, timezone
from zoneinfo import ZoneInfo

import networkx as nx

from app.core.config import settings
from app.core.db import fetch_all
from app.ML.delay_predictor import delay_predictor
from m_learn.features.features_engineering import haversine_km

TZ = ZoneInfo(settings.timezone)
MIN_LAYOVER_MIN = 60
MAX_LAYOVER_MIN = 360
BOOKING_CLOSES_MIN = 60     # same rule as the Express booking service
NETWORK_TTL_SECONDS = 600
MAX_FIRST_LEGS = 10          # cheapest first legs tried per connection airport


class RouteNetwork:
    def __init__(self, airports: list[dict], pairs: list[tuple[int, int]]):
        self.airports = {a["id"]: a for a in airports}
        self.by_code = {a["code"].strip(): a["id"] for a in airports}
        self.graph = nx.DiGraph()
        self.graph.add_nodes_from(self.airports)
        for origin, destination in pairs:
            self.graph.add_edge(origin, destination, km=self.distance(origin, destination))

    def distance(self, a: int, b: int) -> float:
        pa, pb = self.airports[a], self.airports[b]
        return float(haversine_km(pa["latitude"], pa["longitude"], pb["latitude"], pb["longitude"]))

    def candidate_routes(self, origin: int, destination: int, max_stops: int = 1, limit: int = 6) -> list[list[int]]:
        """Airport sequences from shortest to longest, with at most max_stops stops."""
        routes = []
        try:
            for i, path in enumerate(nx.shortest_simple_paths(self.graph, origin, destination, weight="km")):
                if len(path) - 1 <= max_stops + 1:
                    routes.append(path)
                if len(routes) >= limit or i >= 40:
                    break
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            pass
        return routes

    def shortest_km(self, origin: int, destination: int) -> float | None:
        try:
            return nx.dijkstra_path_length(self.graph, origin, destination, weight="km")
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            return None


_cache: dict = {"network": None, "loaded_at": 0.0}
_lock = threading.Lock()


def get_network(db) -> RouteNetwork:
    """The network changes rarely, so it is rebuilt at most every 10 minutes."""
    with _lock:
        if _cache["network"] is None or time.time() - _cache["loaded_at"] > NETWORK_TTL_SECONDS:
            airports = fetch_all(db, "SELECT id, code, city, name, latitude, longitude FROM airports")
            pairs = [(r["origin_id"], r["destination_id"]) for r in fetch_all(
                db, "SELECT DISTINCT origin_id, destination_id FROM flights WHERE is_active")]
            _cache["network"], _cache["loaded_at"] = RouteNetwork(airports, pairs), time.time()
        return _cache["network"]


FLIGHT_SQL = """
SELECT f.id AS flight_id, f.flight_number, f.airline_id, al.code AS airline_code, al.name AS airline,
       al.delay_factor, f.origin_id, ao.code AS origin_code, ao.city AS origin_city,
       f.destination_id, ad.code AS destination_code, ad.city AS destination_city,
       f.departure_time, f.arrival_time, f.duration_minutes, f.cabin_class,
       f.current_price AS price, f.available_seats AS seats_left,
       COALESCE(fs.status, 'ON_TIME') AS status, COALESCE(fs.delay_minutes, 0) AS delay_minutes
FROM flights f
JOIN airlines al ON al.id = f.airline_id
JOIN airports ao ON ao.id = f.origin_id
JOIN airports ad ON ad.id = f.destination_id
LEFT JOIN flight_status fs ON fs.flight_id = f.id
WHERE f.is_active
  AND f.origin_id = ANY(:origins) AND f.destination_id = ANY(:destinations)
  AND f.departure_time >= :t_from AND f.departure_time < :t_to
  AND f.available_seats >= :pax
  AND (CAST(:cabin AS text) IS NULL OR f.cabin_class = CAST(:cabin AS text))
  AND COALESCE(fs.status, 'ON_TIME') IN ('ON_TIME', 'DELAYED')
"""


def _fetch_flights(db, network, origins, destinations, t_from, t_to, pax, cabin) -> list[dict]:
    rows = fetch_all(db, FLIGHT_SQL, {"origins": origins, "destinations": destinations, "t_from": t_from,
                                      "t_to": t_to, "pax": pax, "cabin": cabin})
    for r in rows:
        r["distance_km"] = network.distance(r["origin_id"], r["destination_id"])
    risks = delay_predictor.predict(rows)
    for r, risk in zip(rows, risks):
        r["delay_risk"] = round(float(risk), 3)
    return rows


def _leg(f: dict) -> dict:
    return {
        "flight_id": f["flight_id"], "flight_number": f["flight_number"], "airline": f["airline"],
        "airline_code": f["airline_code"].strip(),
        "origin": {"code": f["origin_code"].strip(), "city": f["origin_city"]},
        "destination": {"code": f["destination_code"].strip(), "city": f["destination_city"]},
        "departure_time": f["departure_time"], "arrival_time": f["arrival_time"],
        "duration_minutes": f["duration_minutes"], "cabin_class": f["cabin_class"], "price": round(f["price"]),
        "seats_left": f["seats_left"], "status": f["status"], "delay_minutes": f["delay_minutes"],
        "delay_risk": f["delay_risk"],
    }


def _itinerary(legs: list[dict], network: RouteNetwork, pax: int) -> dict:
    first, last = legs[0], legs[-1]
    layover = int((legs[1]["departure_time"] - first["arrival_time"]).total_seconds() // 60) if len(legs) == 2 else 0
    km = sum(l["distance_km"] for l in legs)
    shortest = network.shortest_km(first["origin_id"], last["destination_id"]) or km
    price = float(sum(round(l["price"]) for l in legs))
    on_time = 1.0
    for l in legs:
        on_time *= 1 - l["delay_risk"]
    return {
        "id": "+".join(str(l["flight_id"]) for l in legs),
        "stops": len(legs) - 1,
        "via": [l["destination_code"].strip() for l in legs[:-1]],
        "legs": [_leg(l) for l in legs],
        "leg_flight_ids": [l["flight_id"] for l in legs],
        "bookable": len(legs) == 1,   # the booking API books one flight at a time
        "departure_time": first["departure_time"], "arrival_time": last["arrival_time"],
        "total_duration_minutes": int((last["arrival_time"] - first["departure_time"]).total_seconds() // 60),
        "layover_minutes": layover,
        "price_per_person": price, "price_total": price * pax, "currency": "INR",
        "delay_risk": round(1 - on_time, 3),
        "distance_km": round(km, 1), "detour_ratio": round(km / shortest, 2) if shortest else 1.0,
        "seats_left": min(l["seats_left"] for l in legs),
        "airlines": sorted({l["airline"] for l in legs}),
    }


def search_itineraries(db, network: RouteNetwork, origin_id: int, destination_id: int, day: date,
                       passengers: int = 1, cabin: str | None = None, now: datetime | None = None) -> list[dict]:
    """Every direct flight and sensible one-stop connection that leaves on `day` (India time)."""
    now = now or datetime.now(timezone.utc)
    day_start = datetime.combine(day, dtime.min, tzinfo=TZ).astimezone(timezone.utc)
    day_end = day_start + timedelta(days=1)
    first_from = max(day_start, now + timedelta(minutes=BOOKING_CLOSES_MIN))
    if first_from >= day_end:
        return []

    routes = network.candidate_routes(origin_id, destination_id)
    if not routes:
        return []
    vias = sorted({r[1] for r in routes if len(r) == 3})

    first = _fetch_flights(db, network, [origin_id], [destination_id] + vias, first_from, day_end, passengers, cabin)
    second = (_fetch_flights(db, network, vias, [destination_id], first_from, day_end + timedelta(hours=30), passengers, cabin)
              if vias else [])

    items = [_itinerary([f], network, passengers) for f in first if f["destination_id"] == destination_id]

    firsts, seconds = defaultdict(list), defaultdict(list)
    for f in first:
        if f["destination_id"] != destination_id:
            firsts[f["destination_id"]].append(f)
    for f in second:
        seconds[f["origin_id"]].append(f)
    for via in vias:
        for a in sorted(firsts[via], key=lambda f: f["price"])[:MAX_FIRST_LEGS]:
            for b in seconds[via]:
                layover = (b["departure_time"] - a["arrival_time"]).total_seconds() / 60
                if MIN_LAYOVER_MIN <= layover <= MAX_LAYOVER_MIN:
                    items.append(_itinerary([a, b], network, passengers))
    return items