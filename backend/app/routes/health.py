from fastapi import APIRouter, Depends

from app.schemas import HealthResponse
from app.settings import APP_VERSION, Settings, get_settings

router = APIRouter()


@router.get("/api/health", response_model=HealthResponse)
def health(settings: Settings = Depends(get_settings)) -> HealthResponse:
    return HealthResponse(status="ok", model=settings.gemini_live_model, version=APP_VERSION)
