from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Flight(Base):
    __tablename__ = "flights"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    flight_number: Mapped[str] = mapped_column(String(10))
    airline_id: Mapped[int] = mapped_column(ForeignKey("flightdata.airlines.id"))
    origin_id: Mapped[int] = mapped_column(ForeignKey("flightdata.airports.id"))
    destination_id: Mapped[int] = mapped_column(ForeignKey("flightdata.airports.id"))
    departure_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    arrival_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    duration_minutes: Mapped[int] = mapped_column(Integer)
    cabin_class: Mapped[str] = mapped_column(String(20))
    base_price: Mapped[float] = mapped_column(Numeric(10, 2))
    current_price: Mapped[float] = mapped_column(Numeric(10, 2))
    total_seats: Mapped[int] = mapped_column(Integer)
    available_seats: Mapped[int] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean)