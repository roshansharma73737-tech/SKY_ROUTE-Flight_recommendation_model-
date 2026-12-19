from datetime import datetime

from pydantic import BaseModel


class PricePoint(BaseModel):
    recorded_at: datetime
    price: float
    days_to_departure: int | None


class ForecastPoint(BaseModel):
    date: str
    days_to_departure: float
    expected_price: float


class PriceTrendOut(BaseModel):
    flight_id: int
    current_price: float
    lowest: float
    highest: float
    average: float
    change_24h_pct: float | None
    trend: str  # rising, falling, stable or unknown
    history: list[PricePoint]
    forecast: list[ForecastPoint]
    model: str


class PriceAdviceOut(BaseModel):
    flight_id: int
    recommendation: str  # BUY_NOW, WAIT or NEUTRAL
    confidence: float
    current_price: float
    forecast: dict[str, float]
    expected_change_pct: float | None
    reasons: list[str]
    model: str
    model_error_pct: float | None