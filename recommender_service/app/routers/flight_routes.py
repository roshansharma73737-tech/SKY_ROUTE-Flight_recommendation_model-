from datetime import date as Date
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import UserContext, get_user_context, verify_internal_key
from app.schema.flight import DelayRiskOut, FlightDetailOut
from app.schema.price import PriceTrendOut
from app.schema.recommendation_s import SearchResponse
from app.services import recommendation_service as service

router = APIRouter(prefix="/flights", tags=["flights"], dependencies=[Depends(verify_internal_key)])


@router.get("/search", response_model=SearchResponse)
def search_flights(
    background: BackgroundTasks,
    origin: str = Query(min_length=3, max_length=3),
    destination: str = Query(min_length=3, max_length=3),
    date: Date = Query(),
    passengers: int = Query(default=1, ge=1, le=9),
    cabin_class: Literal["economy", "premium_economy", "business"] | None = None,
    sort: Literal["cheapest", "fastest", "best", "fewest_stops"] | None = None,
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_user_context),
):
    result = service.search(db, user, origin=origin, destination=destination, day=date, passengers=passengers,
                            cabin=cabin_class, mode=sort or "best")
    if sort:  # only an explicit choice is a preference signal
        background.add_task(service.log_search, user.user_id, origin.upper(), destination.upper(), date, passengers, sort)
    return result


@router.get("/{flight_id}", response_model=FlightDetailOut)
def flight_details(flight_id: int, db: Session = Depends(get_db)):
    return service.flight_detail(db, flight_id)


@router.get("/{flight_id}/price-trend", response_model=PriceTrendOut)
def price_trend(flight_id: int, db: Session = Depends(get_db)):
    return service.price_trend(db, flight_id)


@router.get("/{flight_id}/delay-risk", response_model=DelayRiskOut)
def delay_risk(flight_id: int, db: Session = Depends(get_db)):
    return service.delay_risk(db, flight_id)