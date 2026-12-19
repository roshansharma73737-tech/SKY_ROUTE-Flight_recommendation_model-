from datetime import date, datetime

from sqlalchemy import BigInteger, Date, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class UserSearch(Base):
    __tablename__ = "user_searches"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(BigInteger)  # plain number, no link to the app schema
    origin_code: Mapped[str] = mapped_column(String(3))
    destination_code: Mapped[str] = mapped_column(String(3))
    travel_date: Mapped[date] = mapped_column(Date)
    passengers: Mapped[int] = mapped_column(Integer)
    sort_priority: Mapped[str | None] = mapped_column(String(15))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())