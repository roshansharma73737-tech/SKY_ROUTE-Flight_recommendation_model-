"""'Similar' options for alternatives: nearby airports and nearby dates."""
from datetime import date, timedelta


def nearby_airports(network, airport_id: int, radius_km: float = 250, limit: int = 2) -> list[tuple[int, float]]:
    """Airports within radius_km that are part of the flight network, closest first."""
    found = []
    for other in network.airports:
        if other != airport_id and network.graph.degree(other) > 0:
            km = network.distance(airport_id, other)
            if km <= radius_km:
                found.append((other, km))
    return sorted(found, key=lambda x: x[1])[:limit]


def date_window(day: date, today: date, span: int = 3) -> list[date]:
    """Days around `day` (not `day` itself) that are not in the past."""
    return [day + timedelta(days=k) for k in range(-span, span + 1) if k != 0 and day + timedelta(days=k) >= today]