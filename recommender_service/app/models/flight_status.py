from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class FlightStatus(Base):
    __tablename__ = "flight_status"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    flight_id: Mapped[int] = mapped_column(ForeignKey("flightdata.flights.id"), unique=True)
    status: Mapped[str] = mapped_column(String(15))
    delay_minutes: Mapped[int] = mapped_column(Integer)
    delay_reason: Mapped[str | None] = mapped_column(String(60))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))