from pydantic import BaseModel, Field


class AskRequest(BaseModel):
    message: str = Field(min_length=1, max_length=300)


class AskResponse(BaseModel):
    reply: str
    intent: str
    confidence: float
    suggestions: list[str]