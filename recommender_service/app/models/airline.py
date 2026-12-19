from sqlalchemy import Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Airline(Base):
    __tablename__ = "airlines"
    __table_args__ = {"schema": "flightdata"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(2), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    price_factor: Mapped[float] = mapped_column(Numeric(4, 2))
    delay_factor: Mapped[float] = mapped_column(Numeric(4, 2))