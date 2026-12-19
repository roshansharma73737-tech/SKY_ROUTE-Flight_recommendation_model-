from datetime import datetime

from pydantic import BaseModel


class AirportRef(BaseModel):
    code: str
    city: str


class LegOut(BaseModel):
    flight_id: int
    flight_number: str
    airline: str
    airline_code: str
    origin: AirportRef
    destination: AirportRef
    departure_time: datetime
    arrival_time: datetime
    duration_minutes: int
    cabin_class: str
    price: float
    seats_left: int
    status: str
    delay_minutes: int
    delay_risk: float


class FlightDetailOut(BaseModel):
    flight_id: int
    flight_number: str
    airline: str
    airline_code: str
    origin: AirportRef
    destination: AirportRef
    departure_time: datetime
    arrival_time: datetime
    duration_minutes: int
    cabin_class: str
    base_price: float
    current_price: float
    seats_left: int
    total_seats: int
    status: str
    delay_minutes: int
    delay_risk: float
    delay_level: str
    distance_km: float
    bookable: bool


class DelayFactor(BaseModel):
    factor: str
    detail: str
    impact: str  # higher, lower or neutral


class DelayRiskOut(BaseModel):
    flight_id: int
    probability: float
    level: str
    status: str
    delay_minutes: int
    model: str
    factors: list[DelayFactor]