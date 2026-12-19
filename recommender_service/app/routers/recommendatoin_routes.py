from datetime import date as Date
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import UserContext, get_user_context, verify_internal_key
from app.schema.recommendation_s import AlternativesResponse, SearchResponse
from app.services import recommendation_service as service

router = APIRouter(prefix="/recommendations", tags=["recommendations"], dependencies=[Depends(verify_internal_key)])


@router.get("/alternatives", response_model=AlternativesResponse)
def alternatives(
    origin: str = Query(min_length=3, max_length=3),
    destination: str = Query(min_length=3, max_length=3),
    date: Date = Query(),
    passengers: int = Query(default=1, ge=1, le=9),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_user_context),
):
    return service.alternatives(db, user, origin=origin, destination=destination, day=date, passengers=passengers)


@router.get("/{kind}", response_model=SearchResponse)
def recommend(
    kind: Literal["best", "cheapest", "fastest"],
    background: BackgroundTasks,
    origin: str = Query(min_length=3, max_length=3),
    destination: str = Query(min_length=3, max_length=3),
    date: Date = Query(),
    passengers: int = Query(default=1, ge=1, le=9),
    limit: int = Query(default=10, ge=1, le=20),
    db: Session = Depends(get_db),
    user: UserContext = Depends(get_user_context),
):
    result = service.search(db, user, origin=origin, destination=destination, day=date, passengers=passengers,
                            mode=kind, limit=limit)
    background.add_task(service.log_search, user.user_id, origin.upper(), destination.upper(), date, passengers, kind)
    return result