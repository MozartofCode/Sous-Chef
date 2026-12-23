"""The next_stage tool declaration (API_CONTRACT.md section 5)."""

from typing import Any

from app.coach.stages import STAGE_IDS

NEXT_STAGE_DESCRIPTION = (
    "Ask the app to move to the next stage. Call this when you see the exit condition of "
    "the current stage. from_stage is the stage being finished. The response says which "
    "stage the app is on now and what to do next."
)


def next_stage_declaration() -> dict[str, Any]:
    # No "behavior" field: the model default (NON_BLOCKING on gemini-4-live and
    # gemini-live-1) is used. See README, "Verify at build time".
    return {
        "name": "next_stage",
        "description": NEXT_STAGE_DESCRIPTION,
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "from_stage": {"type": "STRING", "enum": list(STAGE_IDS)},
                "reason": {"type": "STRING"},
            },
            "required": ["from_stage", "reason"],
        },
    }


def build_tools() -> list[dict[str, Any]]:
    return [{"functionDeclarations": [next_stage_declaration()]}]
