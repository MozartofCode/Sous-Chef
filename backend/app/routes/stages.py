from fastapi import APIRouter

from app.coach.stages import RECIPE, STAGES
from app.schemas import StagesResponse

router = APIRouter()


@router.get("/api/stages", response_model=StagesResponse)
def stages() -> StagesResponse:
    return StagesResponse.model_validate(
        {"recipe": RECIPE, "stages": [s.ui_dict() for s in STAGES]}
    )
