from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import verify_internal_key
from app.schema.price import PriceAdviceOut
from app.services import recommendation_service as service

router = APIRouter(prefix="/prices", tags=["prices"], dependencies=[Depends(verify_internal_key)])


@router.get("/{flight_id}/advice", response_model=PriceAdviceOut)
def buy_now_or_wait(flight_id: int, db: Session = Depends(get_db)):
    return service.price_advice(db, flight_id)  