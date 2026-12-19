from sqlalchemy import BigInteger, Boolean, ForeignKey, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Seat(Base):
    __tablename__ = "seats"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    flight_id: Mapped[int] = mapped_column(ForeignKey("flightdata.flights.id"))
    seat_no: Mapped[str] = mapped_column(String(4))
    seat_type: Mapped[str | None] = mapped_column(String(10))
    extra_price: Mapped[float] = mapped_column(Numeric(8, 2))
    is_available: Mapped[bool] = mapped_column(Boolean)