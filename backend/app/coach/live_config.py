"""The Live connection config, in the camelCase shape the browser SDK takes."""

from typing import Any

from app.coach.prompt import build_system_instruction
from app.coach.tools import build_tools
from app.settings import Settings


def build_live_config(settings: Settings, resume_handle: str | None = None) -> dict[str, Any]:
    # No thinking level: it adds delay and rules out function-response scheduling.
    return {
        "responseModalities": ["AUDIO"],
        "systemInstruction": build_system_instruction(),
        "tools": build_tools(),
        "speechConfig": {
            "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": settings.coach_voice}}
        },
        "proactivity": {"proactiveAudio": True, "proactiveVideo": True},
        "realtimeInputConfig": {"turnCoverage": "TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO"},
        # Mandatory: without it a session with video ends after about 2 minutes.
        "contextWindowCompression": {"slidingWindow": {}},
        "sessionResumption": {"handle": resume_handle} if resume_handle else {},
        "outputAudioTranscription": {},
    }
