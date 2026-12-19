"""Scores and orders itineraries.

Every itinerary gets four penalties scaled 0 to 1 across the results being compared:
price, travel time, hassle (stops, long layovers, detours) and delay risk.
score = 100 x (1 - weighted sum of penalties). A higher score is better.
"""
import statistics

BASE_WEIGHTS = {
    "best":         {"price": 0.35, "duration": 0.30, "hassle": 0.15, "delay": 0.20},
    "cheapest":     {"price": 0.70, "duration": 0.15, "hassle": 0.05, "delay": 0.10},
    "fastest":      {"price": 0.15, "duration": 0.65, "hassle": 0.10, "delay": 0.10},
    "fewest_stops": {"price": 0.15, "duration": 0.25, "hassle": 0.50, "delay": 0.10},
}
MODES = tuple(BASE_WEIGHTS)


def _scale(values: list[float]) -> list[float]:
    low, high = min(values), max(values)
    return [0.0 if high == low else (v - low) / (high - low) for v in values]


def hassle(it: dict) -> float:
    """0 for a non-stop flight; grows with stops, long layovers and detours."""
    return it["stops"] + 0.5 * min(1.0, it["layover_minutes"] / 360) + 0.5 * max(0.0, it["detour_ratio"] - 1)


def _reasons(it: dict, all_items: list[dict]) -> list[str]:
    prices = [i["price_per_person"] for i in all_items]
    risks = [i["delay_risk"] for i in all_items]
    median_price, median_risk = statistics.median(prices), statistics.median(risks)
    out = []
    if it["price_per_person"] == min(prices) and len(all_items) > 1:
        out.append("Lowest fare for this route and day")
    elif median_price - it["price_per_person"] >= 200:
        out.append(f"₹{median_price - it['price_per_person']:,.0f} below the average fare")
    if it["total_duration_minutes"] == min(i["total_duration_minutes"] for i in all_items) and len(all_items) > 1:
        out.append("Shortest travel time")
    if it["stops"] == 0:
        out.append("Non-stop")
    if len(all_items) > 1 and it["delay_risk"] <= 0.8 * median_risk:
        out.append("Lower chance of delay than most options")
    if it["seats_left"] <= 5:
        out.append(f"Only {it['seats_left']} seats left")
    return out[:3]


def rank(itineraries: list[dict], mode: str = "best", weights: dict | None = None) -> list[dict]:
    if not itineraries:
        return []
    w = weights or BASE_WEIGHTS[mode]
    price_p = _scale([i["price_per_person"] for i in itineraries])
    time_p = _scale([i["total_duration_minutes"] for i in itineraries])
    hassle_p = _scale([hassle(i) for i in itineraries])
    delay_p = _scale([i["delay_risk"] for i in itineraries])

    min_price = min(i["price_per_person"] for i in itineraries)
    min_time = min(i["total_duration_minutes"] for i in itineraries)
    for k, it in enumerate(itineraries):
        penalty = w["price"] * price_p[k] + w["duration"] * time_p[k] + w["hassle"] * hassle_p[k] + w["delay"] * delay_p[k]
        it["score"] = round(100 * (1 - penalty), 1)
        it["tags"] = [t for t, ok in (("Cheapest", it["price_per_person"] == min_price),
                                      ("Fastest", it["total_duration_minutes"] == min_time),
                                      ("Non-stop", it["stops"] == 0)) if ok]

    # "Best" orders by score. The other buttons order strictly by what their name says.
    keys = {
        "best": lambda i: (-i["score"], i["price_per_person"]),
        "cheapest": lambda i: (i["price_per_person"], i["total_duration_minutes"]),
        "fastest": lambda i: (i["total_duration_minutes"], i["price_per_person"]),
        "fewest_stops": lambda i: (i["stops"], i["price_per_person"], i["total_duration_minutes"]),
    }
    ordered = sorted(itineraries, key=keys[mode])
    for position, it in enumerate(ordered, start=1):
        it["rank"] = position
        it["recommended"] = position == 1 and mode == "best"
        it["reasons"] = _reasons(it, ordered)
    return ordered