import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import UserContext, get_user_context, verify_internal_key
from app.models.chat_message import ChatMessage
from app.schema.assistant import AskRequest, AskResponse
from app.services.assistant_services import chatbot

log = logging.getLogger("skyroute.assistant")
router = APIRouter(prefix="/assistant", tags=["assistant"], dependencies=[Depends(verify_internal_key)])


@router.post("/ask", response_model=AskResponse)
def ask(body: AskRequest, db: Session = Depends(get_db), user: UserContext = Depends(get_user_context)):
    result = chatbot.ask(body.message, db)
    session_id = f"user-{user.user_id}" if user.user_id else "guest"
    try:  # the answer is returned even if saving the conversation fails
        db.add_all([
            ChatMessage(user_id=user.user_id, session_id=session_id, role="user", content=body.message),
            ChatMessage(user_id=user.user_id, session_id=session_id, role="assistant", content=result["reply"]),
        ])
        db.commit()
    except Exception as exc:
        db.rollback()
        log.warning("Could not save chat messages: %s", exc)
    return result