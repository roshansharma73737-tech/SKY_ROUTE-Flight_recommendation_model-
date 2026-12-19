import hmac
from dataclasses import dataclass

from fastapi import Header, HTTPException

from app.core.config import settings


def verify_internal_key(x_internal_key: str | None = Header(default=None)) -> None:
    """Only the Express backend knows this key. The browser never calls this service."""
    expected = settings.internal_api_key.encode()
    if not x_internal_key or not hmac.compare_digest(x_internal_key.encode(), expected):
        raise HTTPException(status_code=401, detail="Invalid internal key")


@dataclass
class UserContext:
    user_id: int | None
    role: str | None


def get_user_context(
    x_user_id: str | None = Header(default=None),
    x_user_role: str | None = Header(default=None),
) -> UserContext:
    """Express forwards who is asking after it has checked the JWT."""
    user_id = int(x_user_id) if x_user_id and x_user_id.isdigit() else None
    return UserContext(user_id=user_id, role=x_user_role)