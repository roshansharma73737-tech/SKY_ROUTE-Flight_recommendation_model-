from datetime import date, datetime

from pydantic import BaseModel

from app.schema.flight import LegOut


class ItineraryOut(BaseModel):
    id: str
    rank: int
    score: float
    recommended: bool
    tags: list[str]
    reasons: list[str]
    stops: int
    via: list[str]
    legs: list[LegOut]
    leg_flight_ids: list[int]
    bookable: bool
    departure_time: datetime
    arrival_time: datetime
    total_duration_minutes: int
    layover_minutes: int
    price_per_person: float
    price_total: float
    currency: str
    delay_risk: float
    distance_km: float
    detour_ratio: float
    seats_left: int
    airlines: list[str]


class SearchQuery(BaseModel):
    origin: str
    destination: str
    date: date
    passengers: int
    cabin_class: str | None
    sort: str


class PriceSummary(BaseModel):
    lowest: float
    median: float
    highest: float


class SearchResponse(BaseModel):
    query: SearchQuery
    count: int
    direct_count: int
    connecting_count: int
    price_summary: PriceSummary | None
    personalization: dict | None
    message: str | None
    itineraries: list[ItineraryOut]


class DateAlternative(BaseModel):
    date: date
    cheapest_price: float
    fastest_minutes: int
    saving: float
    has_direct: bool


class AirportAlternative(BaseModel):
    origin: str
    destination: str
    cheapest_price: float
    saving: float
    extra_ground_km: float
    note: str


class AlternativesResponse(BaseModel):
    origin: str
    destination: str
    date: date
    cheapest_price: float | None
    date_alternatives: list[DateAlternative]
    airport_alternatives: list[AirportAlternative]