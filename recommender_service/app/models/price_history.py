from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class PriceHistory(Base):
    __tablename__ = "price_history"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    flight_id: Mapped[int] = mapped_column(ForeignKey("flightdata.flights.id"))
    price: Mapped[float] = mapped_column(Numeric(10, 2))
    days_to_departure: Mapped[int | None] = mapped_column(Integer)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())