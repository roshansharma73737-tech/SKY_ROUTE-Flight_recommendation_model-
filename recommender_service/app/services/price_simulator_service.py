"""Live fare movement. Used by tasks/update_prices.py to make fares drift the way real ones do:
up as departure nears, up when the flight fills, and a little random noise."""
import numpy as np


def next_price(current: float, base: float, days_left: float, seats_ratio_sold: float, rng: np.random.Generator) -> float:
    drift = 0.0
    if days_left < 14:
        drift += 0.004 * (14 - days_left) / 14   # pressure builds in the last two weeks
    if seats_ratio_sold > 0.75:
        drift += 0.004                           # nearly full
    shock = rng.normal(0.0, 0.008)
    price = current * (1 + drift + shock)
    return float(round(min(max(price, base * 0.8), base * 3.2)))