"""Pydantic models mirroring docs/API_CONTRACT.md field for field."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

StageId = Literal["gather", "whisk", "move_phone", "melt_butter", "cook", "review"]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    model: str
    version: str


class Recipe(BaseModel):
    title: str
    ingredients: list[str]
    tools: list[str]
    heat: str


class StageOut(BaseModel):
    id: StageId
    order: int
    title: str
    phone_position: str
    user_hint: str
    checklist: list[str]
    heat_on: bool
    next_label: str


class StagesResponse(BaseModel):
    recipe: Recipe
    stages: list[StageOut]


class SessionRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    stage: StageId
    resume_handle: str | None = None


class SessionResponse(BaseModel):
    token: str
    expires_at: str
    new_session_expires_at: str
    model: str
    api_version: str
    live_config: dict[str, Any]
    kickoff_text: str
    stage_messages: dict[StageId, str]
